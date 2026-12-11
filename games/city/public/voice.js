// Hệ thống Proximity Voice Chat WebRTC + Fallback Push-to-Talk Clip qua WebSocket

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export class ProximityVoiceManager {
  constructor({ sendWs, onStatus }) {
    this.sendWs = sendWs;
    this.onStatus = onStatus || (() => {});
    this.localStream = null;
    this.micEnabled = false;
    this.peers = new Map(); // peerId -> { pc, audioEl }
    this.maxHearRadius = 28;
    this.recorder = null;
    this.recChunks = [];
  }

  async toggleMic() {
    if (this.micEnabled) {
      this.disableMic();
      return false;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Trình duyệt yêu cầu HTTPS (Cloudflare Tunnel) hoặc localhost để mở Mic!');
      }
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      this.micEnabled = true;
      this.sendWs('voice_state', { speaking: true });
      for (const { pc } of this.peers.values()) {
        for (const track of this.localStream.getTracks()) {
          pc.addTrack(track, this.localStream);
        }
      }
      this.onStatus('🎙️ Mic đang BẬT (Nói gần trong 28m)');
      return true;
    } catch (err) {
      this.onStatus(`❌ Không mở được Mic: ${err.message}`);
      return false;
    }
  }

  disableMic() {
    this.micEnabled = false;
    this.sendWs('voice_state', { speaking: false });
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    this.onStatus('🔇 Mic đã TẮT');
  }

  createPeerConnection(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    document.body.appendChild(audioEl);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendWs('rtc_ice', { toUserId: peerId, candidate: ev.candidate });
      }
    };

    pc.ontrack = (ev) => {
      if (ev.streams && ev.streams[0]) {
        audioEl.srcObject = ev.streams[0];
        audioEl.play().catch(() => {});
      }
    };

    const entry = { pc, audioEl };
    this.peers.set(peerId, entry);
    return entry;
  }

  async connectToPeer(peerId, selfUserId) {
    if (String(selfUserId) >= String(peerId)) return; // Chỉ phía ID nhỏ chủ động offer
    if (this.peers.has(peerId)) return;
    try {
      const { pc } = this.createPeerConnection(peerId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      this.sendWs('rtc_offer', { toUserId: peerId, sdp: offer });
    } catch {}
  }

  async handleSignal(type, payload) {
    const fromId = String(payload.fromUserId || '');
    if (!fromId) return;
    try {
      if (type === 'rtc_offer') {
        const { pc } = this.createPeerConnection(fromId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendWs('rtc_answer', { toUserId: fromId, sdp: answer });
      } else if (type === 'rtc_answer') {
        const entry = this.peers.get(fromId);
        if (entry) {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        }
      } else if (type === 'rtc_ice') {
        const entry = this.peers.get(fromId);
        if (entry && payload.candidate) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        }
      }
    } catch {}
  }

  updateProximityVolumes(selfPos, remotePlayersMap, selfUserId) {
    for (const [peerId, remote] of remotePlayersMap.entries()) {
      const dist = Math.hypot((remote.x || 0) - (selfPos.x || 0), (remote.z || 0) - (selfPos.z || 0));
      if (dist <= this.maxHearRadius) {
        if (!this.peers.has(peerId) && (this.micEnabled || remote.speaking)) {
          this.connectToPeer(peerId, selfUserId);
        }
        const entry = this.peers.get(peerId);
        if (entry) {
          const vol = Math.max(0, Math.min(1, 1 - Math.max(0, dist - 4) / (this.maxHearRadius - 4)));
          entry.audioEl.volume = vol;
        }
      } else if (this.peers.has(peerId)) {
        const entry = this.peers.get(peerId);
        entry.audioEl.volume = 0;
      }
    }
  }

  removePeer(peerId) {
    const entry = this.peers.get(String(peerId));
    if (!entry) return;
    try { entry.pc.close(); } catch {}
    try { entry.audioEl.remove(); } catch {}
    this.peers.delete(String(peerId));
  }

  // Push-to-Talk ghi âm ngắn gửi thẳng qua WS (hữu ích khi 4G chặn P2P)
  async startHoldTalk() {
    if (!navigator.mediaDevices?.getUserMedia || this.recorder) return;
    try {
      const stream = this.localStream || await navigator.mediaDevices.getUserMedia({ audio: true });
      this._tempPttStream = this.localStream ? null : stream;
      this.recChunks = [];
      this.recorder = new MediaRecorder(stream);
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.recChunks.push(e.data);
      };
      this.recorder.onstop = () => {
        const blob = new Blob(this.recChunks, { type: this.recorder?.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            this.sendWs('voice_clip', { audioBase64: reader.result, mimeType: blob.type });
          }
        };
        reader.readAsDataURL(blob);
        if (this._tempPttStream) {
          this._tempPttStream.getTracks().forEach((t) => t.stop());
          this._tempPttStream = null;
        }
        this.recorder = null;
        this.sendWs('voice_state', { speaking: this.micEnabled });
      };
      this.sendWs('voice_state', { speaking: true });
      this.recorder.start();
    } catch {}
  }

  stopHoldTalk() {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    }
  }

  playIncomingClip(payload) {
    if (!payload?.audioBase64) return;
    const audio = new Audio(payload.audioBase64);
    const vol = Math.max(0.15, 1 - (payload.dist || 0) / 34);
    audio.volume = vol;
    audio.play().catch(() => {});
  }
}
