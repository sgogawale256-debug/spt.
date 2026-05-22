/* ═══════════════════════════════════════════════════════
   VoiceScribe — Speech-to-Text with Audio Feedback
   Uses: Web Speech API (recognition) + SpeechSynthesis (TTS)
   ═══════════════════════════════════════════════════════ */

"use strict";

// ── DOM References ─────────────────────────────────────
const micBtn       = document.getElementById("micBtn");
const micLabel     = document.getElementById("micLabel");
const statusPill   = document.getElementById("statusPill");
const pulseRing    = document.getElementById("pulseRing");
const interimText  = document.getElementById("interimText");
const transcriptBox= document.getElementById("transcriptBox");
const langSelect   = document.getElementById("langSelect");
const audioToggle  = document.getElementById("audioToggle");
const toggleText   = document.getElementById("toggleText");
const speakBtn     = document.getElementById("speakBtn");
const copyBtn      = document.getElementById("copyBtn");
const downloadBtn  = document.getElementById("downloadBtn");
const clearBtn     = document.getElementById("clearBtn");
const wordCount    = document.getElementById("wordCount");
const charCount    = document.getElementById("charCount");
const sessionTimer = document.getElementById("sessionTimer");
const toast        = document.getElementById("toast");
const speedRange   = document.getElementById("speedRange");
const speedVal     = document.getElementById("speedVal");
const vizCanvas    = document.getElementById("vizCanvas");

// ── State ──────────────────────────────────────────────
let recognition    = null;
let isRecording    = false;
let transcript     = "";
let sessionStart   = null;
let timerInterval  = null;
let audioContext   = null;
let analyser       = null;
let sourceNode     = null;
let animFrame      = null;
let stream         = null;

// ── Speed Slider ───────────────────────────────────────
speedRange.addEventListener("input", () => {
  speedVal.textContent = parseFloat(speedRange.value).toFixed(1) + "×";
});

// ── Audio Toggle label ─────────────────────────────────
audioToggle.addEventListener("change", () => {
  toggleText.textContent = audioToggle.checked ? "ON" : "OFF";
});

// ── Check Browser Support ──────────────────────────────
const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

if (!SpeechRecognition) {
  showToast("⚠ Web Speech API not supported. Use Chrome or Edge.", false);
  micBtn.disabled = true;
  micLabel.textContent = "Not Supported";
}

// ── Build Recognition Instance ─────────────────────────
function buildRecognition() {
  const rec = new SpeechRecognition();
  rec.continuous      = true;
  rec.interimResults  = true;
  rec.lang            = langSelect.value;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    isRecording = true;
    micBtn.classList.add("recording");
    micLabel.classList.add("active");
    micLabel.textContent   = "Recording… Click to Stop";
    statusPill.textContent = "LISTENING";
    statusPill.className   = "status-pill active";
    pulseRing.classList.add("pulsing");
    startTimer();
    startVisualizer();
    if (audioToggle.checked) speak("Recording started.");
  };

  rec.onresult = (event) => {
    let interim = "";
    let final   = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        final += text + " ";
      } else {
        interim += text;
      }
    }

    if (interim) {
      interimText.textContent = interim;
      interimText.classList.add("active");
    }

    if (final) {
      transcript += final;
      renderTranscript();
      interimText.textContent = "";
      interimText.classList.remove("active");
      updateStats();

      // Audio feedback: read back the last sentence
      if (audioToggle.checked) {
        const trimmed = final.trim();
        if (trimmed.length > 2) speak(trimmed);
      }
    }
  };

  rec.onerror = (event) => {
    console.error("Speech error:", event.error);
    let msg = "Speech error: " + event.error;
    if (event.error === "not-allowed")  msg = "Microphone access denied.";
    if (event.error === "no-speech")    msg = "No speech detected. Try again.";
    if (event.error === "network")      msg = "Network error occurred.";
    showToast("⚠ " + msg, false);
    stopRecording();
  };

  rec.onend = () => {
    if (isRecording) {
      // Auto restart if still supposed to be recording
      try { rec.start(); } catch(e) { stopRecording(); }
    }
  };

  return rec;
}

// ── Start / Stop Recording ─────────────────────────────
micBtn.addEventListener("click", () => {
  if (!SpeechRecognition) return;
  isRecording ? stopRecording() : startRecording();
});

function startRecording() {
  try {
    recognition = buildRecognition();
    recognition.start();
    // Request mic for visualizer
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(s => { stream = s; setupVisualizer(s); })
      .catch(() => { /* visualizer optional */ });
  } catch (e) {
    showToast("Could not start recognition: " + e.message, false);
  }
}

function stopRecording() {
  isRecording = false;
  if (recognition) { try { recognition.stop(); } catch(e){} recognition = null; }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }

  micBtn.classList.remove("recording");
  micLabel.classList.remove("active");
  micLabel.textContent   = "Click to Start";
  statusPill.textContent = "READY";
  statusPill.className   = "status-pill";
  pulseRing.classList.remove("pulsing");
  interimText.textContent = "Interim speech will appear here…";
  interimText.classList.remove("active");

  stopTimer();
  stopVisualizer();

  if (audioToggle.checked) speak("Recording stopped.");
  showToast("✓ Recording stopped", true);
}

// ── Render Transcript ──────────────────────────────────
function renderTranscript() {
  transcriptBox.innerHTML = "";
  if (!transcript.trim()) {
    transcriptBox.innerHTML = '<p class="placeholder">Your transcribed text will appear here…</p>';
    return;
  }
  const p = document.createElement("p");
  p.textContent = transcript;
  transcriptBox.appendChild(p);
  transcriptBox.scrollTop = transcriptBox.scrollHeight;
}

// ── Stats ──────────────────────────────────────────────
function updateStats() {
  const words = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;
  wordCount.textContent = words;
  charCount.textContent = transcript.length;
}

// ── Session Timer ──────────────────────────────────────
function startTimer() {
  sessionStart = Date.now();
  timerInterval = setInterval(() => {
    const s = Math.floor((Date.now() - sessionStart) / 1000);
    const m = Math.floor(s / 60);
    sessionTimer.textContent =
      String(m).padStart(2,"0") + ":" + String(s % 60).padStart(2,"0");
  }, 1000);
}
function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

// ── Audio Feedback (TTS) ───────────────────────────────
function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang  = langSelect.value;
  utt.rate  = parseFloat(speedRange.value);
  utt.pitch = 1.0;
  utt.volume = 1.0;

  utt.onstart = () => {
    statusPill.textContent = "SPEAKING";
    statusPill.className   = "status-pill speaking";
  };
  utt.onend = () => {
    if (isRecording) {
      statusPill.textContent = "LISTENING";
      statusPill.className   = "status-pill active";
    } else {
      statusPill.textContent = "READY";
      statusPill.className   = "status-pill";
    }
  };

  window.speechSynthesis.speak(utt);
}

// ── Speak All Button ───────────────────────────────────
speakBtn.addEventListener("click", () => {
  const text = transcript.trim();
  if (!text) { showToast("Nothing to speak yet.", false); return; }
  speak(text);
  showToast("🔊 Speaking transcript…", true);
});

// ── Copy Button ────────────────────────────────────────
copyBtn.addEventListener("click", () => {
  if (!transcript.trim()) { showToast("Nothing to copy.", false); return; }
  navigator.clipboard.writeText(transcript.trim()).then(() => {
    showToast("✓ Copied to clipboard!", true);
  }).catch(() => {
    // Fallback
    const ta = document.createElement("textarea");
    ta.value = transcript.trim();
    document.body.appendChild(ta);
    ta.select(); document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("✓ Copied!", true);
  });
});

// ── Download Button ────────────────────────────────────
downloadBtn.addEventListener("click", () => {
  if (!transcript.trim()) { showToast("Nothing to save.", false); return; }
  const blob = new Blob([transcript.trim()], { type: "text/plain" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href = url;
  a.download = "voicescribe-" + new Date().toISOString().slice(0,10) + ".txt";
  a.click();
  URL.revokeObjectURL(url);
  showToast("✓ Saved as .txt file!", true);
});

// ── Clear Button ───────────────────────────────────────
clearBtn.addEventListener("click", () => {
  transcript = "";
  renderTranscript();
  updateStats();
  sessionTimer.textContent = "00:00";
  showToast("✓ Transcript cleared.", true);
  if (audioToggle.checked) speak("Transcript cleared.");
});

// ── Toast Notification ─────────────────────────────────
function showToast(msg, success = true) {
  toast.textContent = msg;
  toast.className   = "toast show" + (success ? " success" : "");
  setTimeout(() => { toast.className = "toast"; }, 3000);
}

// ── Canvas Visualizer ──────────────────────────────────
function setupVisualizer(mediaStream) {
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  analyser     = audioContext.createAnalyser();
  analyser.fftSize = 256;
  sourceNode   = audioContext.createMediaStreamSource(mediaStream);
  sourceNode.connect(analyser);
  drawVisualizer();
}

function drawVisualizer() {
  if (!analyser) return;
  const ctx  = vizCanvas.getContext("2d");
  const bufLen = analyser.frequencyBinCount;
  const data = new Uint8Array(bufLen);

  function draw() {
    animFrame = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(data);

    // Resize canvas to display size
    vizCanvas.width  = vizCanvas.offsetWidth;
    vizCanvas.height = vizCanvas.offsetHeight;

    const W = vizCanvas.width;
    const H = vizCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const barW = (W / bufLen) * 2.2;
    let x = 0;

    for (let i = 0; i < bufLen; i++) {
      const v = data[i] / 255;
      const h = v * H;

      // Gradient bar
      const grad = ctx.createLinearGradient(0, H, 0, H - h);
      grad.addColorStop(0, "#e8ff47");
      grad.addColorStop(1, "#47c8ff");
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, H - h, barW - 1, h);
      x += barW + 1;
    }
    ctx.globalAlpha = 1;
  }
  draw();
}

function startVisualizer() {
  // Visualizer starts when mic stream is ready (see startRecording)
}

function stopVisualizer() {
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
  if (sourceNode) { try { sourceNode.disconnect(); } catch(e){} sourceNode = null; }
  if (audioContext) { audioContext.close(); audioContext = null; }
  analyser = null;

  // Clear canvas
  const ctx = vizCanvas.getContext("2d");
  vizCanvas.width  = vizCanvas.offsetWidth;
  vizCanvas.height = vizCanvas.offsetHeight;
  ctx.clearRect(0, 0, vizCanvas.width, vizCanvas.height);

  // Draw flat idle line
  ctx.strokeStyle = "rgba(122,127,148,0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, vizCanvas.height / 2);
  ctx.lineTo(vizCanvas.width, vizCanvas.height / 2);
  ctx.stroke();
}

// ── Draw idle state on load ────────────────────────────
window.addEventListener("load", () => {
  setTimeout(stopVisualizer, 100);
});

// ── Language change restarts recognition ───────────────
langSelect.addEventListener("change", () => {
  if (isRecording) {
    stopRecording();
    setTimeout(startRecording, 500);
  }
});

// ── Page visibility: pause when hidden ────────────────
document.addEventListener("visibilitychange", () => {
  if (document.hidden && isRecording) stopRecording();
});
