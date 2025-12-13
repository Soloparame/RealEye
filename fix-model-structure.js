const fs = require('fs');
const path = require('path');

const modelPath = path.join(__dirname, 'public', 'tfjs_model', 'model.json');

console.log('Reading model.json...');
let modelJson = JSON.parse(fs.readFileSync(modelPath, 'utf8'));

function fixInboundNodes(obj, depth = 0) {
  if (depth > 15) return obj; // Prevent infinite recursion
  
  if (Array.isArray(obj)) {
    return obj.map(item => fixInboundNodes(item, depth + 1));
  } else if (obj !== null && typeof obj === 'object') {
    const fixed = {};
    for (const key in obj) {
      if (key === 'inbound_nodes') {
        // Fix inbound_nodes structure
        // TensorFlow.js expects: [[{args: [...], kwargs: {}}]]
        // Keras 3.x provides: [{args: [...], kwargs: {}}]
        if (Array.isArray(obj[key])) {
          fixed[key] = obj[key].map((node) => {
            if (typeof node === 'object' && node !== null && !Array.isArray(node)) {
              // This is an object - wrap it in an array to match TensorFlow.js format
              return [node];
            } else if (Array.isArray(node)) {
              // Already an array - check if it needs further wrapping
              if (node.length > 0 && typeof node[0] === 'object' && node[0] !== null && !Array.isArray(node[0])) {
                // Contains objects directly - this is correct
                return node;
              }
              // Might need wrapping if it's nested incorrectly
              return node;
            } else {
              // Unexpected type, wrap in array
              return [node];
            }
          });
        } else if (obj[key] === null || obj[key] === undefined) {
          fixed[key] = [];
        } else {
          // Not an array, make it an empty array
          fixed[key] = [];
        }
      } else if (key === 'nodeData') {
        // Fix nodeData - ensure it's an array
        if (Array.isArray(obj[key])) {
          fixed[key] = obj[key];
        } else if (typeof obj[key] === 'object' && obj[key] !== null) {
          // Convert object to array
          fixed[key] = [];
        } else {
          fixed[key] = [];
        }
      } else if (key === 'batch_shape') {
        // Rename to batch_input_shape
        fixed['batch_input_shape'] = Array.isArray(obj[key]) 
          ? obj[key].map(v => v === null || v === undefined ? null : v)
          : obj[key];
      } else {
        fixed[key] = fixInboundNodes(obj[key], depth + 1);
      }
    }
    return fixed;
  }
  return obj;
}

console.log('Fixing model structure...');
modelJson = fixInboundNodes(modelJson);

console.log('Writing fixed model.json...');
// Write as compact JSON (single line) to match original format
fs.writeFileSync(modelPath, JSON.stringify(modelJson));

console.log('Model.json fixed successfully!');
console.log('Verifying structure...');

// Quick verification
const verify = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
if (verify.modelTopology?.model_config?.config?.layers) {
  const layers = verify.modelTopology.model_config.config.layers;
  let fixedCount = 0;
  layers.forEach((layer, i) => {
    if (layer.inbound_nodes && Array.isArray(layer.inbound_nodes)) {
      layer.inbound_nodes.forEach((node, j) => {
        if (typeof node === 'object' && node !== null && !Array.isArray(node)) {
          console.log(`Warning: Layer ${i} still has object at inbound_nodes[${j}]`);
        } else if (Array.isArray(node) && node.length > 0 && typeof node[0] === 'object') {
          fixedCount++;
        }
      });
    }
  });
  console.log(`Fixed ${fixedCount} inbound_nodes entries`);
}

