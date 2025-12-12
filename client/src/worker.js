
import { pipeline, env } from '@xenova/transformers';

// Configure transformers.js for Vite worker environment
env.allowLocalModels = false;
env.useBrowserCache = true;

class MyTranscriptionPipeline {
    static task = 'automatic-speech-recognition';
    static model = 'Xenova/whisper-tiny.en';
    static instance = null;

    static async getInstance(progress_callback = null) {
        if (this.instance === null) {
            console.log("Worker: Initializing Pipeline...");
            try {
                this.instance = await pipeline(this.task, this.model, {
                    progress_callback,
                    // Use WASM backend for better compatibility
                    device: 'wasm',
                });
                console.log("Worker: Pipeline Initialized");
            } catch (err) {
                console.error("Worker: Pipeline Init Failed", err);
                throw err;
            }
        }
        return this.instance;
    }
}

self.addEventListener('message', async (event) => {
    const { type, audio } = event.data;
    console.log(`Worker: Received message type '${type}'`);
    if (type === 'transcribe') {
        let transcriber;
        try {
            console.log("Worker: Getting Transcriber Instance...");
            transcriber = await MyTranscriptionPipeline.getInstance((data) => {
                // Data contains { status: 'progress', file: '...', progress: 0-100, ... }
                if (data.status === 'progress') {
                    // Log only specific progress points to avoid spam?
                    // console.log("Worker: Download Progress", data.progress);
                    self.postMessage({
                        type: 'download',
                        data: {
                            status: 'progress',
                            file: data.file,
                            progress: data.progress
                        }
                    });
                } else {
                    console.log("Worker: Download Status", data.status);
                    self.postMessage({ type: 'download', data });
                }
            });
        } catch (initErr) {
            console.error("Worker: Critical Init Error", initErr);
            self.postMessage({ type: 'init-error', data: initErr.message });
            return; // Stop processing if initialization fails
        }

        try {
            console.log("Worker: Starting Transcription on Audio length:", audio.length);
            let output = await transcriber(audio, {
                chunk_length_s: 30,
                stride_length_s: 5,
                language: 'english',
                task: 'transcribe',
                sampling_rate: 16000,
            });
            console.log("Worker: Transcription Complete", output);

            self.postMessage({ type: 'result', data: output.text });
        } catch (err) {
            console.error("Worker: Transcription Runtime Error", err);
            self.postMessage({ type: 'error', data: err.message });
        }
    }
});
