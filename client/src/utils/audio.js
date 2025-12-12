export async function readAudioFrom(file) {
    const response = await fetch(file);
    const arrayBuffer = await response.arrayBuffer();
    const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });

    try {
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        let audio = audioBuffer.getChannelData(0); // get first channel
        return audio;
    } finally {
        // Critical: Close context to prevent resource exhaustion/hangs
        await audioContext.close();
    }
}
