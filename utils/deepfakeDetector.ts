import * as tf from '@tensorflow/tfjs';

export interface DetectionResult {
  label: 'real' | 'fake';
  confidence: number;
}

class DeepfakeDetector {
  private model: tf.LayersModel | null = null;
  private isModelLoading: boolean = false;
  private modelPath: string = '/tfjs_model/model.json';

  /**
   * Fix model JSON for Keras 3.x compatibility
   */
  private fixKeras3Model(modelJson: any): any {
    // Deep clone
    const fixed = JSON.parse(JSON.stringify(modelJson));
    
    // Fix functional model structure
    if (fixed.modelTopology?.model_config?.config) {
      const config = fixed.modelTopology.model_config.config;
      
      // Fix layers' inbound_nodes
      if (config.layers && Array.isArray(config.layers)) {
        config.layers.forEach((layer: any) => {
          if (layer.inbound_nodes === undefined) {
            layer.inbound_nodes = [];
          } else if (!Array.isArray(layer.inbound_nodes)) {
            layer.inbound_nodes = [];
          } else {
            // Ensure each node is properly formatted
            layer.inbound_nodes = layer.inbound_nodes.map((node: any) => {
              if (!Array.isArray(node)) {
                return [];
              }
              return node.map((item: any) => {
                if (Array.isArray(item)) return item;
                if (typeof item === 'object') return [];
                return item;
              });
            });
          }
        });
      }
      
      // Fix input_layers and output_layers
      if (config.input_layers) {
        config.input_layers = config.input_layers.map((layer: any) => 
          Array.isArray(layer) ? layer : []
        );
      }
      if (config.output_layers) {
        config.output_layers = config.output_layers.map((layer: any) => 
          Array.isArray(layer) ? layer : []
        );
      }
    }
    
    return fixed;
  }

  /**
   * Restructure Keras 3.x model for TensorFlow.js compatibility
   */
  private restructureKeras3Model(modelJson: any): any {
    const fixed = JSON.parse(JSON.stringify(modelJson));
    
    // Fix nested config.config structure for functional models
    // TensorFlow.js expects the config at model_config.config level, not nested deeper
    if (fixed.modelTopology?.model_config?.config) {
      const parentConfig = fixed.modelTopology.model_config.config;
      const nestedConfig = parentConfig.config;
      
      if (nestedConfig) {
        // Flatten the nested structure - move everything from config.config to config
        // Move input_layers
        if (nestedConfig.input_layers !== undefined) {
          parentConfig.input_layers = Array.isArray(nestedConfig.input_layers) 
            ? nestedConfig.input_layers 
            : [];
        }
        
        // Move output_layers
        if (nestedConfig.output_layers !== undefined) {
          parentConfig.output_layers = Array.isArray(nestedConfig.output_layers) 
            ? nestedConfig.output_layers 
            : [];
        }
        
        // Move layers (this is critical)
        if (nestedConfig.layers !== undefined) {
          parentConfig.layers = Array.isArray(nestedConfig.layers) 
            ? nestedConfig.layers 
            : [];
        }
        
        // Move other important properties
        if (nestedConfig.name !== undefined) {
          parentConfig.name = nestedConfig.name;
        }
        if (nestedConfig.trainable !== undefined) {
          parentConfig.trainable = nestedConfig.trainable;
        }
        
        // Remove the nested config to avoid confusion
        delete parentConfig.config;
      }
      
      // Ensure input_layers and output_layers exist and are arrays
      if (!parentConfig.input_layers || !Array.isArray(parentConfig.input_layers)) {
        parentConfig.input_layers = [];
      }
      
      if (!parentConfig.output_layers || !Array.isArray(parentConfig.output_layers)) {
        parentConfig.output_layers = [];
      }
      
      // Ensure layers exists and is an array
      if (!parentConfig.layers || !Array.isArray(parentConfig.layers)) {
        parentConfig.layers = [];
      }
    }
    
    return fixed;
  }

  /**
   * Check if model is loaded
   */
  isModelLoaded(): boolean {
    return this.model !== null;
  }

  /**
   * Load the TensorFlow.js model
   */
  async loadModel(): Promise<void> {
    if (this.model) {
      console.log('Model already loaded, skipping...');
      return; // Model already loaded
    }

    if (this.isModelLoading) {
      console.log('Model is already loading, waiting...');
      // Wait for ongoing load to complete with timeout
      const maxWait = 60000; // 60 seconds max wait
      const startTime = Date.now();
      while (this.isModelLoading && (Date.now() - startTime) < maxWait) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (this.model) {
        return; // Model loaded by other call
      }
      throw new Error('Model loading timeout - another load operation took too long');
    }

    this.isModelLoading = true;
    try {
      console.log('Loading TensorFlow.js model from:', this.modelPath);
      
      // Fetch model JSON
      const response = await fetch(this.modelPath);
      if (!response.ok) {
        throw new Error(`Model file not found: ${response.status} ${response.statusText}`);
      }
      
      const modelJson = await response.json();
      console.log('Model JSON fetched, restructuring for TensorFlow.js...');
      
      // Restructure for Keras 3.x compatibility
      const restructured = this.restructureKeras3Model(modelJson);
      
      // Create custom IOHandler with restructured model
      const basePath = this.modelPath.substring(0, this.modelPath.lastIndexOf('/'));
      const weightsManifest = restructured.weightsManifest || [];
      
      const customIOHandler: tf.io.IOHandler = {
        load: async () => {
          // Load weights in parallel to avoid blocking
          const allWeightPaths: Array<{path: string, spec: any}> = [];
          
          // Collect all weight paths and specs
          for (const manifest of weightsManifest) {
            if (manifest.paths && Array.isArray(manifest.paths)) {
              for (const weightPath of manifest.paths) {
                const weightSpec = manifest.weights?.find((w: any) => 
                  w.name && weightPath.includes(w.name.split('/').pop() || '')
                );
                allWeightPaths.push({
                  path: weightPath,
                  spec: weightSpec
                });
              }
            }
          }
          
          console.log(`[WEIGHTS] Loading ${allWeightPaths.length} weight files in chunks...`);
          
          // Load weights in smaller chunks with more yielding to avoid blocking
          const chunkSize = 3; // Smaller chunks for better responsiveness
          const weightResults: Array<{data: ArrayBuffer, spec: any}> = [];
          const weightsStartTime = Date.now();
          
          for (let i = 0; i < allWeightPaths.length; i += chunkSize) {
            const chunk = allWeightPaths.slice(i, i + chunkSize);
            console.log(`[WEIGHTS] Loading chunk ${Math.floor(i/chunkSize) + 1}/${Math.ceil(allWeightPaths.length/chunkSize)} (files ${i+1}-${Math.min(i+chunkSize, allWeightPaths.length)})...`);
            
            // Load chunk in parallel
            const chunkPromises = chunk.map(async (item, chunkIndex) => {
              const globalIndex = i + chunkIndex;
              const weightUrl = `${basePath}/${item.path}`;
              
              try {
                const fetchStart = Date.now();
                const weightResponse = await fetch(weightUrl);
                if (!weightResponse.ok) {
                  throw new Error(`Failed to load weight: ${item.path}`);
                }
                
                const arrayBuffer = await weightResponse.arrayBuffer();
                const fetchTime = Date.now() - fetchStart;
                console.log(`[WEIGHTS] ✓ Loaded ${globalIndex + 1}/${allWeightPaths.length}: ${item.path} (${(arrayBuffer.byteLength/1024/1024).toFixed(2)}MB, ${fetchTime}ms)`);
                
                return {
                  data: arrayBuffer,
                  spec: {
                    name: item.spec?.name || item.path,
                    shape: item.spec?.shape || [],
                    dtype: item.spec?.dtype || 'float32'
                  }
                };
              } catch (err: any) {
                console.error(`[WEIGHTS] ✗ Error loading weight ${item.path}:`, err);
                throw err;
              }
            });
            
            // Wait for chunk to complete
            const chunkResults = await Promise.all(chunkPromises);
            weightResults.push(...chunkResults);
            console.log(`[WEIGHTS] Chunk complete. Total loaded: ${weightResults.length}/${allWeightPaths.length}`);
            
            // Yield to browser between chunks - longer delay for better responsiveness
            await new Promise(resolve => {
              // Use requestIdleCallback if available, otherwise setTimeout
              if ('requestIdleCallback' in window) {
                requestIdleCallback(() => setTimeout(resolve, 10), { timeout: 100 });
              } else {
                setTimeout(resolve, 100);
              }
            });
          }
          
          const weightSpecs = weightResults.map(r => r.spec);
          const weightData = weightResults.map(r => r.data);
          const weightsTime = Date.now() - weightsStartTime;
          const totalSize = weightData.reduce((sum, buf) => sum + buf.byteLength, 0);
          
          console.log(`[WEIGHTS] ✓ All ${allWeightPaths.length} weight files loaded successfully (${(totalSize/1024/1024).toFixed(2)}MB total, ${weightsTime}ms)`);
          
          return {
            modelTopology: restructured.modelTopology,
            weightSpecs: weightSpecs,
            weightData: weightData
          };
        }
      };
      
      // Load using custom IOHandler with timeout
      // Wrap in a way that yields to browser periodically
      try {
        // Yield before starting model load
        await new Promise(resolve => {
          if ('requestIdleCallback' in window) {
            requestIdleCallback(() => setTimeout(resolve, 50), { timeout: 200 });
          } else {
            setTimeout(resolve, 100);
          }
        });
        
        console.log('[MODEL] Starting TensorFlow.js model construction...');
        console.log('[MODEL] Model topology structure:', {
          hasModelTopology: !!restructured.modelTopology,
          hasConfig: !!restructured.modelTopology?.model_config,
          hasLayers: !!restructured.modelTopology?.model_config?.config?.layers,
          layerCount: restructured.modelTopology?.model_config?.config?.layers?.length || 0
        });
        
        const loadStartTime = Date.now();
        console.log('[MODEL] Calling tf.loadLayersModel()...');
        
        const loadPromise = tf.loadLayersModel(customIOHandler);
        const timeoutPromise = new Promise<tf.LayersModel>((_, reject) => {
          setTimeout(() => {
            const elapsed = Date.now() - loadStartTime;
            console.error(`[MODEL] TIMEOUT after ${elapsed}ms - model loading took too long`);
            reject(new Error('Model loading timeout - took too long'));
          }, 60000);
        });
        
        this.model = await Promise.race([loadPromise, timeoutPromise]);
        const loadTime = Date.now() - loadStartTime;
        console.log(`[MODEL] Model loaded successfully in ${loadTime}ms`);
        console.log('[MODEL] Model inputs:', this.model.inputs?.length || 0);
        console.log('[MODEL] Model outputs:', this.model.outputs?.length || 0);
        
        // Yield after loading to let browser catch up
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (loadError: any) {
        console.error('[MODEL] Detailed load error:', loadError);
        console.error('[MODEL] Error stack:', loadError.stack);
        console.error('[MODEL] Error name:', loadError.name);
        console.error('[MODEL] Error message:', loadError.message);
        throw new Error(`Failed to load model: ${loadError.message || JSON.stringify(loadError)}`);
      }
      
      // Verify model has expected structure
      if (!this.model) {
        throw new Error('Model loaded but is null');
      }

      // Get model input shape
      const inputs = this.model.inputs;
      if (inputs && inputs.length > 0) {
        console.log('Model input shape:', inputs[0].shape);
      }
      
      // Warm up the model with a dummy input (defer to avoid blocking)
      // Do this asynchronously so it doesn't block
      setTimeout(async () => {
        try {
          if (!this.model) return;
          const dummyInput = tf.zeros([1, 224, 224, 3]);
          const prediction = this.model.predict(dummyInput);
          // Dispose prediction if it's a tensor
          if (prediction instanceof tf.Tensor) {
            prediction.dispose();
          } else if (Array.isArray(prediction)) {
            prediction.forEach(t => t instanceof tf.Tensor && t.dispose());
          }
          dummyInput.dispose();
          console.log('Model warmed up successfully');
        } catch (warmupError: any) {
          console.warn('Model warmup failed, but model is loaded:', warmupError.message);
          // Don't fail if warmup fails - model might still work
        }
      }, 100);
    } catch (error: any) {
      console.error('Error loading model:', error);
      console.error('Error details:', {
        message: error.message,
        stack: error.stack,
        name: error.name
      });
      this.model = null;
      const errorMessage = error.message || error.toString() || 'Unknown error';
      throw new Error(`Failed to load deepfake detection model: ${errorMessage}`);
    } finally {
      this.isModelLoading = false;
    }
  }

  /**
   * Extract frames from video at regular intervals
   */
  private extractFrames(video: HTMLVideoElement, numFrames: number = 10): Promise<ImageData[]> {
    return new Promise((resolve, reject) => {
      const frames: ImageData[] = [];
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }

      // Ensure video dimensions are valid
      if (video.videoWidth === 0 || video.videoHeight === 0) {
        reject(new Error('Invalid video dimensions'));
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const duration = video.duration;
      
      if (!isFinite(duration) || duration <= 0) {
        // If duration is not available, try to extract from current frame
        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          resolve([imageData]);
        } catch (err) {
          reject(new Error('Could not extract frames from video'));
        }
        return;
      }

      const interval = Math.max(0.1, duration / (numFrames + 1));
      const targetTimes: number[] = [];

      for (let i = 1; i <= numFrames; i++) {
        const time = Math.min(interval * i, duration - 0.1);
        targetTimes.push(time);
      }

      let currentIndex = 0;
      let seekTimeout: NodeJS.Timeout;

      const cleanup = () => {
        if (seekTimeout) clearTimeout(seekTimeout);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
      };

      const onError = () => {
        cleanup();
        if (frames.length > 0) {
          resolve(frames);
        } else {
          reject(new Error('Error extracting frames'));
        }
      };

      const onSeeked = () => {
        try {
          if (ctx && canvas && video.readyState >= 2) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            frames.push(imageData);
            currentIndex++;

            if (currentIndex >= targetTimes.length) {
              cleanup();
              resolve(frames);
            } else {
              // Seek to next frame
              video.currentTime = targetTimes[currentIndex];
              // Reset timeout
              if (seekTimeout) clearTimeout(seekTimeout);
              seekTimeout = setTimeout(() => {
                cleanup();
                if (frames.length > 0) {
                  resolve(frames);
                } else {
                  reject(new Error('Timeout extracting frames'));
                }
              }, 5000);
            }
          }
        } catch (err) {
          cleanup();
          if (frames.length > 0) {
            resolve(frames);
          } else {
            reject(err);
          }
        }
      };

      video.addEventListener('seeked', onSeeked);
      video.addEventListener('error', onError);

      // Start processing
      if (targetTimes.length > 0) {
        video.currentTime = targetTimes[0];
        seekTimeout = setTimeout(() => {
          cleanup();
          if (frames.length > 0) {
            resolve(frames);
          } else {
            reject(new Error('Timeout extracting frames'));
          }
        }, 5000);
      } else {
        // No frames to extract, try current frame
        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          resolve([imageData]);
        } catch (err) {
          reject(new Error('Could not extract frame'));
        }
      }
    });
  }

  /**
   * Preprocess image data for model input
   */
  private preprocessFrame(imageData: ImageData): tf.Tensor4D {
    // Use tf.tidy to automatically clean up intermediate tensors
    return tf.tidy(() => {
      // Convert ImageData to tensor
      const tensor = tf.browser.fromPixels(imageData);
      
      // Resize to 224x224 (common input size for deepfake models)
      const resized = tf.image.resizeBilinear(tensor, [224, 224]);
      
      // Normalize to [0, 1] range
      const normalized = resized.div(255.0);
      
      // Expand dimensions to add batch dimension: [1, 224, 224, 3]
      const batched = normalized.expandDims(0);
      
      // Return the batched tensor (tf.tidy will handle cleanup of intermediates)
      return batched as tf.Tensor4D;
    });
  }

  /**
   * Analyze a single frame - wrapped to be truly async and non-blocking
   */
  private async analyzeFrame(frame: ImageData): Promise<number> {
    if (!this.model) {
      throw new Error('Model not loaded');
    }

    // Use Promise.resolve to break up the call stack and yield to browser
    return new Promise(async (resolve, reject) => {
      try {
        // Yield before preprocessing
        await new Promise(r => setTimeout(r, 0));
        
        const preprocessed = this.preprocessFrame(frame);
        
        // Yield again before prediction
        await new Promise(r => setTimeout(r, 0));
        
        // Wrap prediction with timeout to prevent infinite blocking
        let prediction: tf.Tensor;
        try {
          console.log('Running model prediction...');
          
        // Direct prediction with timeout wrapper
        // Note: TensorFlow.js predict() is synchronous and will block
        // We wrap it in a Promise.race to timeout if it hangs
        console.log('[PREDICT] Starting prediction (this may take 10-30 seconds)...');
        console.log('[PREDICT] Preprocessed tensor shape:', preprocessed.shape);
        console.log('[PREDICT] Model ready:', !!this.model);
        
        const predictStartTime = Date.now();
        
        const predictionPromise = new Promise<tf.Tensor>((resolvePred, rejectPred) => {
          // Use a worker-like approach: run in next event loop tick
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              try {
                console.log('[PREDICT] About to call model.predict()...');
                console.log('[PREDICT] This will block the main thread - browser may freeze');
                const startTime = Date.now();
                
                // This is where it will block
                const result = this.model!.predict(preprocessed) as tf.Tensor;
                const elapsed = Date.now() - startTime;
                console.log(`[PREDICT] Prediction completed in ${elapsed}ms`);
                console.log('[PREDICT] Prediction tensor shape:', result.shape);
                resolvePred(result);
              } catch (err: any) {
                console.error('[PREDICT] Prediction error:', err);
                console.error('[PREDICT] Error details:', {
                  message: err.message,
                  stack: err.stack,
                  name: err.name
                });
                rejectPred(err);
              }
            });
          });
        });
        
        const timeoutPromise = new Promise<tf.Tensor>((_, rejectTimeout) => {
          setTimeout(() => {
            const elapsed = Date.now() - predictStartTime;
            console.error(`[PREDICT] TIMEOUT after ${elapsed}ms - prediction took too long`);
            rejectTimeout(new Error('Model prediction timeout after 30 seconds - the model may be too complex or incompatible. Consider using backend processing.'));
          }, 30000); // 30 second timeout
        });
        
        prediction = await Promise.race([predictionPromise, timeoutPromise]);
        const totalTime = Date.now() - predictStartTime;
        console.log(`[PREDICT] Prediction tensor ready (total time: ${totalTime}ms)`);
        } catch (predictError: any) {
          preprocessed.dispose();
          console.error('Prediction failed:', predictError);
          throw new Error(`Model prediction failed: ${predictError.message}`);
        }
        
        // Yield before getting data (this can be CPU-intensive)
        await new Promise(r => setTimeout(r, 0));
        
        let values: Float32Array | Int32Array | Uint8Array;
        try {
          // Get data in a deferred way
          await new Promise<void>((resolveData) => {
            setTimeout(async () => {
              try {
                values = await prediction.data();
                resolveData();
              } catch (err) {
                reject(err);
              }
            }, 0);
          });
        } catch (dataError: any) {
          preprocessed.dispose();
          prediction.dispose();
          throw new Error(`Failed to get prediction data: ${dataError.message}`);
        }
        
        const shape = prediction.shape;
        
        // Clean up immediately
        preprocessed.dispose();
        prediction.dispose();
        
        // Yield after cleanup
        await new Promise(r => setTimeout(r, 0));
        
        // Handle different output formats
        // Common formats:
        // 1. Single value [fake_prob] - sigmoid output
        // 2. Two values [real_prob, fake_prob] - softmax output
        // 3. Single value [logit] - needs sigmoid
        
        let fakeProbability: number;
        
        if (values.length === 1) {
          // Single output: could be probability or logit
          const value = values[0];
          // If value is between 0 and 1, treat as probability
          // Otherwise, apply sigmoid
          if (value >= 0 && value <= 1) {
            fakeProbability = value;
          } else {
            // Apply sigmoid: 1 / (1 + exp(-x))
            fakeProbability = 1 / (1 + Math.exp(-value));
          }
        } else if (values.length === 2) {
          // Two outputs: [real_prob, fake_prob] or [fake_prob, real_prob]
          // Check which one is higher to determine order
          if (values[0] > values[1]) {
            // Likely [fake_prob, real_prob]
            fakeProbability = values[0];
          } else {
            // Likely [real_prob, fake_prob]
            fakeProbability = values[1];
          }
        } else {
          // Multiple outputs: use argmax or first value
          // For binary classification, typically first value is fake
          fakeProbability = values[0];
        }
        
        // Clamp between 0 and 1
        const result = Math.max(0, Math.min(1, fakeProbability));
        resolve(result);
      } catch (error: any) {
        console.error('Error analyzing frame:', error);
        reject(error);
      }
    });
  }

  /**
   * Analyze video file and return detection result
   */
  async analyzeVideo(videoFile: File, onProgress?: (message: string) => void): Promise<DetectionResult> {
    if (!this.model) {
      onProgress?.('Loading model...');
      await this.loadModel();
    }
    
    // Verify model is actually loaded and valid
    if (!this.model) {
      throw new Error('Model failed to load. Please refresh the page and try again.');
    }
    
    // Skip model verification to avoid blocking - we'll catch errors during actual prediction
    // The verification step was causing hangs, so we'll verify during first real prediction instead
    console.log('[ANALYZE] Model loaded, skipping verification to avoid blocking...');
    console.log('[ANALYZE] Model object:', {
      hasModel: !!this.model,
      inputs: this.model?.inputs?.length || 0,
      outputs: this.model?.outputs?.length || 0
    });
    onProgress?.('Model ready, starting analysis...');

    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      video.playsInline = true;

      // Create object URL for video
      const url = URL.createObjectURL(videoFile);
      let isResolved = false;

      const cleanup = () => {
        URL.revokeObjectURL(url);
        video.src = '';
        video.load();
      };

      // Overall timeout (60 seconds max)
      const overallTimeout = setTimeout(() => {
        if (!isResolved) {
          isResolved = true;
          cleanup();
          reject(new Error('Analysis timeout - video processing took too long. Please try a shorter video.'));
        }
      }, 60000);

      video.onloadedmetadata = async () => {
        try {
          console.log('[VIDEO] Video metadata loaded');
          console.log('[VIDEO] Video dimensions:', video.videoWidth, 'x', video.videoHeight);
          console.log('[VIDEO] Video duration:', video.duration, 'seconds');
          
          onProgress?.('Video loaded, extracting frames...');
          
          // Wait a bit for video to be fully ready
          await new Promise(resolve => setTimeout(resolve, 200));
          
          // Use just 1 frame for faster processing and to avoid blocking
          // Can increase later if needed, but 1 frame is enough for testing
          const numFrames = 1;
          console.log(`[VIDEO] Extracting ${numFrames} frame from video...`);
          onProgress?.(`Extracting ${numFrames} frame from video...`);
          
          // Extract frames from video with timeout
          const frameExtractionStart = Date.now();
          const frameExtractionPromise = this.extractFrames(video, numFrames);
          const frameTimeout = new Promise<ImageData[]>((_, reject) => {
            setTimeout(() => {
              const elapsed = Date.now() - frameExtractionStart;
              console.error(`[VIDEO] Frame extraction timeout after ${elapsed}ms`);
              reject(new Error('Frame extraction timeout'));
            }, 30000);
          });
          
          const frames = await Promise.race([frameExtractionPromise, frameTimeout]);
          const frameExtractionTime = Date.now() - frameExtractionStart;
          console.log(`[VIDEO] ✓ Extracted ${frames.length} frame(s) in ${frameExtractionTime}ms`);
          
          if (frames.length === 0) {
            clearTimeout(overallTimeout);
            if (!isResolved) {
              isResolved = true;
              cleanup();
              reject(new Error('No frames extracted from video'));
            }
            return;
          }

          onProgress?.(`Analyzing ${frames.length} frames...`);

          // Analyze each frame with progress updates and yielding
          const predictions: number[] = [];
          for (let i = 0; i < frames.length; i++) {
            try {
              onProgress?.(`Analyzing frame ${i + 1}/${frames.length}...`);
              
              // Yield to browser before each frame analysis
              await new Promise(resolve => {
                if ('requestIdleCallback' in window) {
                  requestIdleCallback(() => setTimeout(resolve, 50), { timeout: 100 });
                } else {
                  setTimeout(resolve, 50);
                }
              });
              
              // Add timeout for each frame analysis (10 seconds max per frame)
              const frameAnalysisPromise = this.analyzeFrame(frames[i]);
              const frameTimeout = new Promise<number>((_, reject) => {
                setTimeout(() => reject(new Error('Frame analysis timeout')), 10000);
              });
              
              const fakeProb = await Promise.race([frameAnalysisPromise, frameTimeout]);
              predictions.push(fakeProb);
              console.log(`Frame ${i + 1}/${frames.length} analyzed: ${(fakeProb * 100).toFixed(2)}% fake`);
              
              // Yield after each frame to keep UI responsive
              await new Promise(resolve => setTimeout(resolve, 100));
            } catch (error) {
              console.error(`Error analyzing frame ${i + 1}:`, error);
              // Continue with other frames even if one fails
            }
          }

          if (predictions.length === 0) {
            clearTimeout(overallTimeout);
            if (!isResolved) {
              isResolved = true;
              cleanup();
              reject(new Error('Failed to analyze any frames'));
            }
            return;
          }

          onProgress?.('Calculating results...');

          // Calculate average prediction
          const avgFakeProb = predictions.reduce((a, b) => a + b, 0) / predictions.length;

          // Determine result
          const isFake = avgFakeProb > 0.5;
          const confidence = isFake ? avgFakeProb : 1 - avgFakeProb;

          console.log(`Analysis complete: ${isFake ? 'FAKE' : 'REAL'} with ${(confidence * 100).toFixed(2)}% confidence`);

          clearTimeout(overallTimeout);
          if (!isResolved) {
            isResolved = true;
            cleanup();
            resolve({
              label: isFake ? 'fake' : 'real',
              confidence: Math.max(0, Math.min(1, confidence)), // Clamp between 0 and 1
            });
          }
        } catch (error) {
          clearTimeout(overallTimeout);
          if (!isResolved) {
            isResolved = true;
            cleanup();
            reject(error);
          }
        }
      };

      video.onerror = () => {
        clearTimeout(overallTimeout);
        if (!isResolved) {
          isResolved = true;
          cleanup();
          reject(new Error('Failed to load video'));
        }
      };

      // Load video
      video.src = url;
    });
  }

  /**
   * Dispose of the model to free memory
   */
  dispose(): void {
    if (this.model) {
      this.model.dispose();
      this.model = null;
    }
  }
}

// Export singleton instance
export const deepfakeDetector = new DeepfakeDetector();

