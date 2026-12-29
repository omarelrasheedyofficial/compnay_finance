// تسجيل صوت قصير بيقف لوحده بعد السكوت. بيشتغل في Safari وChrome وجوه الأبلكيشن المثبّت.
const SILENCE_MS = 2000;  // سكوت بعد الكلام → وقف
const NO_SPEECH_MS = 8000; // مفيش كلام خالص → وقف
const MAX_MS = 20000;

export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

// لازم تتنادى من ضغطة زرار. بترجّع { stop, done } و done بترجّع ملف الصوت
export async function startRecording() {
  // AudioContext لازم يتعمل قبل أي await عشان iOS يسمح بيه
  const Context = window.AudioContext || window.webkitAudioContext;
  const context = Context ? new Context() : null;
  context?.resume();

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // فلاتر المتصفح ساعات بتشوّه الكلام وبتغلّط القراءة، فبنسيب بس ظبط العلو
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
  } catch (err) {
    context?.close();
    throw err;
  }

  const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported?.(t));
  const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 });
  const chunks = [];
  let timer;

  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const done = new Promise((resolve) => {
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop()); // عشان المايك يتقفل
      context?.close();
      resolve(new Blob(chunks, { type: recorder.mimeType || type || "audio/mp4" }));
    };
  });

  let analyser = null;
  if (context) {
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
  }
  const samples = new Float32Array(1024);
  const started = Date.now();
  let lastSound = 0;
  let peak = 0;

  recorder.start();
  timer = setInterval(() => {
    const now = Date.now();
    if (analyser) {
      analyser.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
      // الحد بيتظبط على علو صوت المايك نفسه، عشان المايك الواطي ما يتقطعش
      peak = Math.max(peak, level);
      if (level > Math.max(0.008, peak * 0.15)) lastSound = now;
    }
    if (now - started > MAX_MS
      || (lastSound && now - lastSound > SILENCE_MS)
      || (!lastSound && now - started > NO_SPEECH_MS)) stop();
  }, 100);

  return { stop, done };
}
