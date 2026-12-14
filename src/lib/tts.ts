export async function playTtsVoice(
  text: string,
  onStart?: () => void,
  onEnd?: () => void
): Promise<void> {
  const provider = localStorage.getItem('ai_voice_provider') || 'browser';
  const apiKey = localStorage.getItem('ai_voice_api_key') || '';
  const externalVoiceId = localStorage.getItem('ai_voice_external_id') || '';
  const cleanText = text.replace(/[*#`_]/g, '');

  // 1. ElevenLabs TTS Provider
  if (provider === 'elevenlabs' && apiKey) {
    try {
      const voiceId = externalVoiceId || '21m00Tcm4TlvDq8ikWAM'; // Default ElevenLabs voice (Rachel)
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.5, similarity_boost: 0.75 }
        })
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        if (onStart) onStart();
        audio.onended = () => { if (onEnd) onEnd(); };
        audio.onerror = () => { if (onEnd) onEnd(); };
        await audio.play();
        return;
      }
    } catch (err) {
      console.warn("ElevenLabs TTS error, falling back to browser synthesis", err);
    }
  }

  // 2. OpenAI TTS Provider
  if (provider === 'openai' && apiKey) {
    try {
      const voice = externalVoiceId || 'nova'; // nova, alloy, echo, fable, onyx, shimmer
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'tts-1',
          input: cleanText,
          voice: voice
        })
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        if (onStart) onStart();
        audio.onended = () => { if (onEnd) onEnd(); };
        audio.onerror = () => { if (onEnd) onEnd(); };
        await audio.play();
        return;
      }
    } catch (err) {
      console.warn("OpenAI TTS error, falling back to browser synthesis", err);
    }
  }

  // 3. Fallback to Browser Speech Synthesis (Web Speech API)
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    const savedVoiceName = localStorage.getItem('ai_voice_name');
    const savedRate = Number(localStorage.getItem('ai_voice_rate')) || 1.0;
    const savedPitch = Number(localStorage.getItem('ai_voice_pitch')) || 1.0;

    const voices = window.speechSynthesis.getVoices();
    if (savedVoiceName && voices.length > 0) {
      const matchedVoice = voices.find(v => v.name === savedVoiceName);
      if (matchedVoice) utterance.voice = matchedVoice;
    } else {
      const ruVoice = voices.find(v => v.lang.includes('ru') || v.lang.includes('RU'));
      if (ruVoice) utterance.voice = ruVoice;
    }

    utterance.lang = utterance.voice?.lang || 'ru-RU';
    utterance.rate = savedRate;
    utterance.pitch = savedPitch;

    utterance.onstart = () => { if (onStart) onStart(); };
    utterance.onend = () => { if (onEnd) onEnd(); };
    utterance.onerror = () => { if (onEnd) onEnd(); };

    window.speechSynthesis.speak(utterance);
  }
}
