/* ============================================================
   Ghi âm & Quay màn hình — app.js
   Dùng MediaRecorder API (không thư viện ngoài → nhẹ nhất)
   Ưu tiên định dạng MP4 (H.264 + AAC), dự phòng WebM
   ============================================================ */
'use strict';

/* ---------- Các mức chất lượng (bitrate) ----------
   Nội dung bài giảng (chữ, slide) ít chuyển động,
   nên bitrate vừa phải đã cho hình ảnh rõ + dung lượng nhẹ. */
const QUALITY_PRESETS = {
  low:    { video: 500000,  audio: 64000,  hint: '~4–5 MB/phút video · đủ rõ cho slide & chữ' },
  medium: { video: 1200000, audio: 128000, hint: '~9–11 MB/phút video · cân bằng nét & dung lượng' },
  high:   { video: 2500000, audio: 192000, hint: '~18–20 MB/phút video · dành khi cần chi tiết cao' },
};

/* ---------- Danh sách MIME ưu tiên ----------
   MP4 (H.264 + AAC) đứng đầu: quen thuộc, nhẹ, mở được mọi nơi.
   Nếu trình duyệt chưa hỗ trợ → tự động rơi xuống WebM. */
const VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', // H.264 baseline + AAC-LC
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
const VIDEO_ONLY_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];
const AUDIO_MIME_CANDIDATES = [
  'audio/mp4;codecs=mp4a.40.2', // AAC-LC trong MP4
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
];

/* ---------- Trạng thái ứng dụng ---------- */
const state = {
  mediaRecorder: null,
  chunks: [],
  stream: null,
  mode: null,          // 'screen' | 'audio'
  mimeType: '',
  startTime: 0,        // thời điểm bắt đầu (ms)
  pausedTotal: 0,      // tổng thời gian đã tạm dừng (ms)
  pauseStart: 0,       // thời điểm bấm tạm dừng gần nhất
  isRecording: false,
  isPaused: false,
  timerId: null,
  lastBlob: null,
  lastUrl: null,
};

/* ---------- Tra cứu phần tử DOM ---------- */
const $ = (id) => document.getElementById(id);
const els = {
  preview: $('preview'),
  previewPlaceholder: $('previewPlaceholder'),
  recIndicator: $('recIndicator'),
  timerText: $('timerText'),
  btnScreen: $('btnScreen'),
  btnAudio: $('btnAudio'),
  btnPause: $('btnPause'),
  btnStop: $('btnStop'),
  btnReset: $('btnReset'),
  qualitySelect: $('qualitySelect'),
  qualityHint: $('qualityHint'),
  micCheck: $('micCheck'),
  supportBanner: $('supportBanner'),
  resultSection: $('resultSection'),
  resultVideo: $('resultVideo'),
  resultAudio: $('resultAudio'),
  resultInfo: $('resultInfo'),
  downloadBtn: $('downloadBtn'),
  formatInfo: $('formatInfo'),
};

/* ============================================================
   Tiện ích
   ============================================================ */

/** Chọn MIME đầu tiên mà trình duyệt hỗ trợ. */
function pickMime(candidates) {
  if (!('MediaRecorder' in window)) return '';
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch (_) { /* một số trình duyệt kén cú pháp → bỏ qua */ }
  }
  return '';
}

/** Đuôi file theo MIME đã chọn. */
function extensionFor(mime) {
  return mime.includes('mp4') ? 'mp4' : 'webm';
}

/** Định dạng thời gian mm:ss (hoặc h:mm:ss). */
function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Tên file tự động: quay-man-hinh_20261220_143005.mp4 */
function buildFileName(mode, mime) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const prefix = mode === 'screen' ? 'quay-man-hinh' : 'ghi-am';
  return `${prefix}_${stamp}.${extensionFor(mime)}`;
}

/** Dung lượng dễ đọc. */
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Dừng toàn bộ track (giải phóng micro/màn hình). */
function stopAllTracks() {
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  els.preview.srcObject = null;
}

/* ============================================================
   Giao diện
   ============================================================ */

function setRecordingUI(recording) {
  els.btnScreen.hidden = recording;
  els.btnAudio.hidden = recording;
  els.btnPause.hidden = !recording;
  els.btnStop.hidden = !recording;
  els.recIndicator.hidden = !recording;
  els.qualitySelect.disabled = recording;
  els.micCheck.disabled = recording;
  if (!recording) {
    els.btnPause.textContent = '⏸️ Tạm dừng';
    els.previewPlaceholder.hidden = false;
    els.preview.hidden = true;
  }
}

function updateTimer() {
  let elapsed = Date.now() - state.startTime - state.pausedTotal;
  if (state.isPaused) elapsed -= Date.now() - state.pauseStart;
  els.timerText.textContent = formatTime(elapsed);
}

function updateQualityHint() {
  const q = QUALITY_PRESETS[els.qualitySelect.value] || QUALITY_PRESETS.medium;
  els.qualityHint.textContent = q.hint;
}

function showResult(blob, mime) {
  const name = buildFileName(state.mode, mime);
  const isAudio = state.mode === 'audio';

  els.resultVideo.hidden = isAudio;
  els.resultAudio.hidden = !isAudio;
  const player = isAudio ? els.resultAudio : els.resultVideo;
  player.src = state.lastUrl;

  els.downloadBtn.href = state.lastUrl;
  els.downloadBtn.download = name;

  const codecText = mime.replace('video/', '').replace('audio/', '');
  els.resultInfo.textContent =
    `Định dạng: ${codecText} · Dung lượng: ${formatBytes(blob.size)} · File: ${name}`;
  els.resultSection.hidden = false;
  els.resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideResult() {
  els.resultSection.hidden = true;
  els.resultVideo.removeAttribute('src');
  els.resultAudio.removeAttribute('src');
  if (state.lastUrl) {
    URL.revokeObjectURL(state.lastUrl);
    state.lastUrl = null;
  }
  state.lastBlob = null;
}

function showError(message) {
  // Thông báo thân thiện bằng popup đơn giản (nhẹ, không cần thư viện)
  alert('⚠️ ' + message);
}

/* ============================================================
   Lấy luồng (stream) ghi hình
   ============================================================ */

/** Ghép video từ màn hình + âm thanh từ micro (nếu được chọn). */
async function getScreenStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
    throw new Error(
      isIOS
        ? 'iPhone/iPad chưa hỗ trợ quay màn hình qua trình duyệt web. Bạn có thể dùng chế độ "Chỉ ghi âm", hoặc dùng tính năng Ghi lại màn hình có sẵn của iOS (Trung tâm điều khiển).'
        : 'Trình duyệt này không hỗ trợ quay màn hình. Hãy thử Chrome/Edge/Safari mới nhất trên máy tính.'
    );
  }

  // Xin quyền chia sẻ màn hình (kèm thử audio hệ thống — có thể không khả dụng)
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: true,
  });

  const wantMic = els.micCheck.checked;
  if (!wantMic) return display; // chỉ lấy màn hình (+ audio hệ thống nếu có)

  try {
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    // Ưu tiên tiếng micro; dừng audio hệ thống của display để tránh trùng lặp
    display.getAudioTracks().forEach((t) => t.stop());
    return new MediaStream([...display.getVideoTracks(), ...mic.getAudioTracks()]);
  } catch (_) {
    // Không lấy được micro → cứ dùng màn hình
    return display;
  }
}

/** Chỉ lấy micro. */
async function getAudioStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Trình duyệt không hỗ trợ truy cập micro.');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  });
}

/* ============================================================
   Ghi âm / Quay
   ============================================================ */

async function startRecording(mode) {
  if (state.isRecording) return;
  hideResult();
  state.mode = mode;
  state.chunks = [];
  state.pausedTotal = 0;
  state.isPaused = false;

  try {
    // 1. Lấy luồng media
    state.stream = mode === 'screen' ? await getScreenStream() : await getAudioStream();

    // 2. Xem trước (chỉ với có hình)
    if (state.stream.getVideoTracks().length > 0) {
      els.preview.srcObject = state.stream;
      els.preview.hidden = false;
      els.previewPlaceholder.hidden = true;
      els.preview.play().catch(() => {});
    }

    // 3. Chọn MIME phù hợp với luồng thực tế
    const hasVideo = state.stream.getVideoTracks().length > 0;
    const hasAudio = state.stream.getAudioTracks().length > 0;
    let candidates;
    if (!hasVideo && hasAudio) candidates = AUDIO_MIME_CANDIDATES;
    else if (hasVideo && !hasAudio) candidates = VIDEO_ONLY_CANDIDATES;
    else candidates = VIDEO_MIME_CANDIDATES;

    const mime = pickMime(candidates);
    if (!mime) {
      stopAllTracks();
      throw new Error('Trình duyệt không hỗ trợ định dạng ghi âm/quay nào (MediaRecorder).');
    }
    state.mimeType = mime;

    // 4. Tạo MediaRecorder với bitrate theo chất lượng đã chọn
    const q = QUALITY_PRESETS[els.qualitySelect.value] || QUALITY_PRESETS.medium;
    const options = { mimeType: mime };
    if (hasVideo) options.videoBitsPerSecond = q.video;
    if (hasAudio) options.audioBitsPerSecond = q.audio;

    const rec = new MediaRecorder(state.stream, options);
    state.mediaRecorder = rec;

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) state.chunks.push(e.data);
    };
    rec.onstop = onRecordingStop;
    rec.onerror = (e) => {
      showError(`Lỗi khi ghi: ${(e.error && e.error.message) || 'không xác định'}.`);
      stopRecording();
    };

    // Người dùng bấm "Dừng chia sẻ" trên thanh hệ thống → tự kết thúc
    state.stream.getVideoTracks().forEach((t) =>
      t.addEventListener('ended', () => { if (state.isRecording) stopRecording(); })
    );

    // 5. Bắt đầu — gom dữ liệu mỗi 1 giây để an toàn khi trình duyệt tắt đột ngột
    rec.start(1000);
    state.isRecording = true;
    state.startTime = Date.now();
    setRecordingUI(true);
    updateTimer();
    state.timerId = setInterval(updateTimer, 500);
  } catch (err) {
    stopAllTracks();
    let msg = (err && err.message) || 'Đã xảy ra lỗi không xác định.';
    if (err && err.name === 'NotAllowedError') {
      msg = 'Bạn đã từ chối quyền truy cập. Hãy chọn "Cho phép" khi trình duyệt hỏi.';
    } else if (err && err.name === 'NotFoundError') {
      msg = 'Không tìm thấy thiết bị phù hợp (micro/màn hình).';
    }
    showError(msg);
    setRecordingUI(false);
  }
}

/** Dừng ghi (kết thúc phiên MediaRecorder). */
function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    state.mediaRecorder.stop();
  }
}

/** Xử lý sau khi dừng: ghép dữ liệu → file → hiện kết quả. */
function onRecordingStop() {
  clearInterval(state.timerId);
  state.timerId = null;
  state.isRecording = false;
  state.isPaused = false;
  setRecordingUI(false);
  stopAllTracks();

  if (state.chunks.length === 0) {
    showError('Bản ghi rỗng — có thể bạn chưa bấm "Dừng & Lưu" hoặc ghi quá ngắn.');
    return;
  }

  const blob = new Blob(state.chunks, { type: state.mimeType });
  state.lastBlob = blob;
  state.lastUrl = URL.createObjectURL(blob);
  showResult(blob, state.mimeType);
}

/** Tạm dừng / tiếp tục. */
function togglePause() {
  if (!state.mediaRecorder || state.mediaRecorder.state === 'inactive') return;
  if (state.isPaused) {
    state.mediaRecorder.resume();
    state.pausedTotal += Date.now() - state.pauseStart;
    state.isPaused = false;
    els.btnPause.textContent = '⏸️ Tạm dừng';
  } else {
    state.mediaRecorder.pause();
    state.pauseStart = Date.now();
    state.isPaused = true;
    els.btnPause.textContent = '▶️ Tiếp tục';
  }
}

/** Quay lại trạng thái chuẩn bị (sau khi có kết quả). */
function resetApp() {
  hideResult();
  setRecordingUI(false);
}

/* ============================================================
   Khởi tạo
   ============================================================ */

function init() {
  const hasRecorder = 'MediaRecorder' in window;
  const hasDisplay = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  const hasUserMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  // 1. Thông báo hỗ trợ
  if (!hasRecorder) {
    els.supportBanner.hidden = false;
    els.supportBanner.textContent =
      '❌ Trình duyệt không hỗ trợ MediaRecorder. Hãy dùng Chrome, Edge hoặc Firefox phiên bản mới.';
    els.btnScreen.disabled = true;
    els.btnAudio.disabled = true;
  } else if (!hasDisplay) {
    els.supportBanner.hidden = false;
    els.supportBanner.textContent =
      '⚠️ Thiết bị/trình duyệt này chưa hỗ trợ quay màn hình qua web (thường gặp trên iPhone/iPad). Bạn vẫn dùng được chế độ "Chỉ ghi âm".';
    els.btnScreen.disabled = true;
  } else if (!window.isSecureContext) {
    els.supportBanner.hidden = false;
    els.supportBanner.textContent =
      '⚠️ Trang đang chạy không an toàn (cần HTTPS hoặc localhost) nên trình duyệt sẽ từ chối micro/màn hình.';
  }

  // 2. Thông tin định dạng sẽ dùng
  const videoMime = pickMime(VIDEO_MIME_CANDIDATES) || 'không hỗ trợ';
  const audioMime = pickMime(AUDIO_MIME_CANDIDATES) || 'không hỗ trợ';
  els.formatInfo.textContent =
    `Đầu ra: ${videoMime} · Âm thanh: ${audioMime}`;

  // 3. Gợi ý chất lượng
  updateQualityHint();
  els.qualitySelect.addEventListener('change', updateQualityHint);

  // 4. Sự kiện nút bấm
  els.btnScreen.addEventListener('click', () => startRecording('screen'));
  els.btnAudio.addEventListener('click', () => startRecording('audio'));
  els.btnStop.addEventListener('click', stopRecording);
  els.btnPause.addEventListener('click', togglePause);
  els.btnReset.addEventListener('click', resetApp);

  // 5. Cảnh báo khi rời trang lúc đang ghi
  window.addEventListener('beforeunload', (e) => {
    if (state.isRecording) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

document.addEventListener('DOMContentLoaded', init);