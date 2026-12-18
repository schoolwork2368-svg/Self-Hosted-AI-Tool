class LocalPilotClient {
    constructor() {
        this.ws = null;
        this.serverUrl = '';
        this.httpBaseUrl = '';
        this.wsUrl = '';
        this.token = null;
        this.isAuthenticated = false;
        this.manualDisconnect = false;
        this.reconnectTimer = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.pingInterval = null;
        
        // Stream state
        this.streamPaused = false;
        this.streamQuality = 'auto';
        this.streamScale = 1.0;
        this.audioEnabled = false;
        this.audioAvailable = false;
        this.currentVolume = 0.5;
        this.isMuted = false;
        
        // Zoom/Pan state
        this.zoomLevel = 1.0;
        this.minZoom = 1.0;
        this.maxZoom = 5.0;
        this.panX = 0;
        this.panY = 0;
        this.isDragging = false;
        this.lastTouchDistance = 0;
        this.lastTouchCenter = { x: 0, y: 0 };
        
        // Fullscreen state
        this.isFullscreen = false;
        this.controlsVisible = true;
        this.controlsHideTimer = null;
        
        // Audio context for playback
        this.audioContext = null;
        this.audioBuffer = [];
        this.audioPlaying = false;
        
        // DOM elements
        this.streamImg = null;
        this.streamPlaceholder = null;
        this.streamContainer = null;
        this.streamWrapper = null;
        this.zoomIndicator = null;
        
        this.initElements();
        this.bindEvents();
        this.loadSavedConfig();
    }
    
    initElements() {
        this.pairingScreen = document.getElementById('pairing-screen');
        this.mainScreen = document.getElementById('main-screen');
        this.serverUrlInput = document.getElementById('server-url');
        this.pairingPinInput = document.getElementById('pairing-pin');
        this.connectBtn = document.getElementById('connect-btn');
        this.pairingError = document.getElementById('pairing-error');
        this.disconnectBtn = document.getElementById('disconnect-btn');
        this.statusIndicator = document.getElementById('status-indicator');
        this.connectionStatus = document.getElementById('connection-status');
        this.commandInput = document.getElementById('command-input');
        this.sendBtn = document.getElementById('send-btn');
        this.voiceBtn = document.getElementById('voice-btn');
        this.approveBtn = document.getElementById('approve-btn');
        this.denyBtn = document.getElementById('deny-btn');
        this.scanQrBtn = document.getElementById('scan-qr-btn');
        this.qrScannerModal = document.getElementById('qr-scanner-modal');
        this.closeQrBtn = document.getElementById('close-qr-btn');
        this.qrReaderContainer = document.getElementById('qr-reader-container');
        this.qrError = document.getElementById('qr-error');
        this.switchCameraBtn = document.getElementById('switch-camera-btn');
        this.cameraInfo = document.getElementById('camera-info');
        this.qrManualUrl = document.getElementById('qr-manual-url');
        this.qrManualPin = document.getElementById('qr-manual-pin');
        
        // Stream elements
        this.streamImg = document.getElementById('stream');
        this.streamPlaceholder = document.getElementById('stream-placeholder');
        this.streamContainer = document.getElementById('stream-container');
        this.streamWrapper = document.getElementById('stream-wrapper');
        this.zoomIndicator = document.getElementById('zoom-indicator');
        
        // Control elements
        this.fullscreenBtn = document.getElementById('fullscreen-btn');
        this.pauseBtn = document.getElementById('pause-btn');
        this.playBtn = document.getElementById('play-btn');
        this.qualitySelect = document.getElementById('quality-select');
        this.muteBtn = document.getElementById('mute-btn');
        this.unmuteBtn = document.getElementById('unmute-btn');
        this.volumeSlider = document.getElementById('volume-slider');
        this.streamControls = document.getElementById('stream-controls');
        
        // Header/footer
        this.header = document.getElementById('header');
        this.footer = document.getElementById('footer');
        this.mainContent = document.getElementById('main-content');
        
        // Approval modal
        this.approvalModal = document.getElementById('approval-modal');
        this.approvalText = document.getElementById('approval-text');
        this.pendingApprovalResolve = null;
        this.qrScanner = null;
        this.currentCameraIndex = 0;
    }
    
    bindEvents() {
        // Pairing events
        this.connectBtn.addEventListener('click', () => this.connect());
        this.disconnectBtn.addEventListener('click', () => this.disconnect());
        this.sendBtn.addEventListener('click', () => this.sendCommand());
        this.commandInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendCommand();
            }
        });
        this.approveBtn.addEventListener('click', () => this.handleApproval(true));
        this.denyBtn.addEventListener('click', () => this.handleApproval(false));
        this.voiceBtn.addEventListener('click', () => this.startVoiceInput());
        
        this.serverUrlInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.pairingPinInput.focus();
        });
        this.pairingPinInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.connect();
        });
        
        this.scanQrBtn.addEventListener('click', () => this.openQrScanner());
        this.closeQrBtn.addEventListener('click', () => this.closeQrScanner());
        this.switchCameraBtn.addEventListener('click', () => this.switchCamera());
        
        // Stream control events
        this.fullscreenBtn.addEventListener('click', () => this.toggleFullscreen());
        this.pauseBtn.addEventListener('click', () => this.pauseStream());
        this.playBtn.addEventListener('click', () => this.resumeStream());
        this.qualitySelect.addEventListener('change', (e) => this.setQuality(e.target.value));
        this.muteBtn.addEventListener('click', () => this.toggleMute(true));
        this.unmuteBtn.addEventListener('click', () => this.toggleMute(false));
        this.volumeSlider.addEventListener('input', (e) => this.setVolume(e.target.value / 100));
        
        // Touch/pointer events for zoom and pan
        this.streamContainer.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        this.streamContainer.addEventListener('pointermove', (e) => this.onPointerMove(e));
        this.streamContainer.addEventListener('pointerup', (e) => this.onPointerUp(e));
        this.streamContainer.addEventListener('pointerleave', (e) => this.onPointerUp(e));
        this.streamContainer.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        
        // Touch events for pinch zoom
        this.streamContainer.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
        this.streamContainer.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
        this.streamContainer.addEventListener('touchend', (e) => this.onTouchEnd(e), { passive: false });
        
        // Double tap to reset zoom
        this.streamContainer.addEventListener('dblclick', (e) => this.resetZoom());
        
        // Controls visibility
        this.streamWrapper.addEventListener('pointerenter', () => this.showControls());
        this.streamWrapper.addEventListener('pointerleave', () => this.hideControlsDelayed());
        this.streamWrapper.addEventListener('touchstart', () => this.showControls());
        
        // Fullscreen change
        document.addEventListener('fullscreenchange', () => this.onFullscreenChange());
        
        // Prevent context menu on stream
        this.streamContainer.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    
    loadSavedConfig() {
        const savedUrl = localStorage.getItem('localpilot_server_url');
        if (savedUrl) this.serverUrlInput.value = savedUrl;
        
        const savedVolume = localStorage.getItem('localpilot_volume');
        if (savedVolume !== null) {
            this.currentVolume = parseFloat(savedVolume);
            this.volumeSlider.value = this.currentVolume * 100;
        }
        
        const savedQuality = localStorage.getItem('localpilot_quality');
        if (savedQuality) {
            this.streamQuality = savedQuality;
            this.qualitySelect.value = savedQuality;
        }
    }
    
    normalizeServerUrl(rawUrl) {
        let normalized = rawUrl.trim();
        if (!/^[a-zA-Z]+:\/\//.test(normalized)) {
            const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
            normalized = `${protocol}${normalized}`;
        }
        
        const parsed = new URL(normalized);
        let basePath = parsed.pathname.replace(/\/+$/, '');
        if (basePath.endsWith('/ws')) {
            basePath = basePath.slice(0, -3);
        }
        
        const isSecure = parsed.protocol === 'wss:' || parsed.protocol === 'https:';
        const httpProtocol = isSecure ? 'https:' : 'http:';
        const wsProtocol = isSecure ? 'wss:' : 'ws:';
        
        return {
            displayUrl: `${wsProtocol}//${parsed.host}${basePath}`,
            httpBaseUrl: `${httpProtocol}//${parsed.host}${basePath}`,
            wsUrl: `${wsProtocol}//${parsed.host}${basePath}/ws`
        };
    }
    
    async connect() {
        const url = this.serverUrlInput.value.trim();
        const pin = this.pairingPinInput.value.trim();
        
        if (!url || !pin) {
            this.showError('Please enter both server URL and PIN');
            return;
        }
        
        let urls;
        try {
            urls = this.normalizeServerUrl(url);
        } catch {
            this.showError('Invalid server URL');
            return;
        }
        
        this.pairingError.classList.add('hidden');
        this.pairingError.textContent = '';
        this.serverUrl = urls.displayUrl;
        this.httpBaseUrl = urls.httpBaseUrl;
        this.wsUrl = urls.wsUrl;
        this.manualDisconnect = false;
        this.isAuthenticated = false;
        this.setConnecting(true);
        
        if (window.location.protocol === 'https:' && !urls.httpBaseUrl.startsWith('https:')) {
            this.showError('Mixed content blocked: GitHub Pages (HTTPS) cannot connect to an insecure ws:// URL. Use a wss:// tunnel (Tailscale Serve or Cloudflare Tunnel) in front of your server.');
            this.setConnecting(false);
            return;
        }
        
        try {
            const pairResp = await fetch(`${this.httpBaseUrl}/api/pair`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pin })
            });
            
            if (!pairResp.ok) {
                const err = await pairResp.json().catch(() => ({}));
                throw new Error(err.detail || 'Pairing failed');
            }
            
            const { token } = await pairResp.json();
            this.token = token;
            localStorage.setItem('localpilot_server_url', this.serverUrl);
            this.connectWebSocket();
        } catch (err) {
            let msg = err.message || 'Failed to connect to server';
            if (msg.includes('Failed to fetch') || msg.includes('network')) {
                msg = 'Cannot reach server. Make sure your phone is on the same network (or Tailscale) and can reach ' + this.httpBaseUrl;
            }
            this.showError(msg);
            this.setConnecting(false);
        }
    }
    
    openQrScanner() {
        this.qrError.classList.add('hidden');
        this.qrError.textContent = '';
        this.qrScannerModal.classList.remove('hidden');
        this.qrScannerModal.classList.add('active');
        
        if (this.qrManualUrl && this.qrManualPin) {
            this.qrManualUrl.textContent = this.serverUrlInput.value || 'wss://your-pc.tailnet.ts.net';
            this.qrManualPin.textContent = this.pairingPinInput.value || '6-digit PIN';
        }
        
        if (typeof Html5Qrcode === 'undefined') {
            this.showQrError('QR scanner library failed to load. Please enter the URL and PIN manually.');
            return;
        }
        
        if (!this.qrScanner) {
            try {
                this.qrScanner = new Html5Qrcode("qr-reader-container");
            } catch (err) {
                this.showQrError('Failed to initialize camera scanner. Please enter manually.');
                return;
            }
        }
        
        Html5Qrcode.getCameras().then(devices => {
            if (devices && devices.length) {
                const camera = devices[this.currentCameraIndex || 0];
                this.showCameraInfo(camera);
                return this.qrScanner.start(
                    camera.id,
                    { fps: 10, qrbox: 250 },
                    (decodedText) => this.handleQrResult(decodedText),
                    (errorMessage) => {}
                );
            } else {
                this.showQrError('No camera found. Please enter the URL and PIN manually.');
            }
        }).catch(err => {
            this.showQrError('Camera access denied. Please allow camera permission to scan QR codes.');
        });
    }
    
    showCameraInfo(camera) {
        const label = camera.label || `Camera ${this.currentCameraIndex + 1}`;
        const isFront = /front|selfie/i.test(label);
        const hint = isFront ? ' (front/selfie)' : ' (back)';
        const el = document.getElementById('camera-info');
        if (el) el.textContent = `Using${hint}`;
    }
    
    closeQrScanner() {
        this.qrScannerModal.classList.add('hidden');
        this.qrScannerModal.classList.remove('active');
        if (this.qrScanner) {
            this.qrScanner.stop().then(() => {}).catch(() => {});
            this.qrScanner = null;
        }
    }
    
    switchCamera() {
        Html5Qrcode.getCameras().then(devices => {
            if (!devices || devices.length < 2) {
                this.showQrError('Only one camera available on this device.');
                return;
            }
            this.currentCameraIndex = (this.currentCameraIndex || 0) + 1;
            this.currentCameraIndex %= devices.length;
            if (this.qrScanner) {
                this.qrScanner.stop().then(() => {
                    const camera = devices[this.currentCameraIndex];
                    this.showCameraInfo(camera);
                    return this.qrScanner.start(
                        camera.id,
                        { fps: 10, qrbox: 250 },
                        (decodedText) => this.handleQrResult(decodedText),
                        () => {}
                    );
                }).catch(err => {
                    this.showQrError('Failed to switch camera. Try closing and reopening the scanner.');
                });
            }
        }).catch(err => {
            this.showQrError('Failed to switch camera.');
        });
    }
    
    handleQrResult(text) {
        this.closeQrScanner();
        const parts = text.split('|');
        if (parts.length >= 3 && parts[0] === 'LP://connect') {
            this.serverUrlInput.value = parts[1];
            this.pairingPinInput.value = parts[2];
            this.pairingPinInput.focus();
        } else {
            this.showQrError('Invalid QR code format. Please try again.');
            this.openQrScanner();
        }
    }
    
    showQrError(msg) {
        this.qrError.textContent = msg;
        this.qrError.classList.remove('hidden');
    }
    
    connectWebSocket() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        
        this.ws = new WebSocket(this.wsUrl);
        this.ws.binaryType = 'arraybuffer';
        
        this.ws.onopen = () => {
            console.log('WebSocket connected');
            this.reconnectAttempts = 0;
            this.ws.send(JSON.stringify({ 
                type: 'auth', 
                token: this.token,
                audio: this.audioEnabled
            }));
            this.startPing();
        };
        
        this.ws.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
                this.handleBinaryMessage(event.data);
            } else {
                this.handleMessage(JSON.parse(event.data));
            }
        };
        
        this.ws.onclose = () => {
            console.log('WebSocket closed');
            this.stopPing();
            if (this.manualDisconnect || !this.token) {
                return;
            }
            if (!this.isAuthenticated) {
                this.showError('WebSocket connection failed. Check URL/TLS and try again.');
                this.setConnecting(false);
                this.token = null;
                return;
            }
            this.attemptReconnect();
        };
        
        this.ws.onerror = (err) => {
            console.error('WebSocket error:', err);
        };
    }
    
    handleBinaryMessage(arrayBuffer) {
        const uint8Array = new Uint8Array(arrayBuffer);
        
        // Check if it's audio data (prefixed with "AUDIO:")
        if (uint8Array.length >= 6) {
            const prefix = String.fromCharCode(...uint8Array.slice(0, 6));
            if (prefix === 'AUDIO:') {
                this.handleAudioData(uint8Array.slice(6));
                return;
            }
        }
        
        // Otherwise treat as image frame
        this.handleStreamFrame(arrayBuffer);
    }
    
    handleAudioData(audioData) {
        if (!this.audioEnabled || this.isMuted) return;
        
        // Initialize audio context on first audio data
        if (!this.audioContext) {
            this.initAudioContext();
        }
        
        // Queue audio for playback
        this.queueAudio(audioData);
    }
    
    initAudioContext() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.startAudioPlayback();
        } catch (e) {
            console.warn('Audio context initialization failed:', e);
        }
    }
    
    queueAudio(audioData) {
        if (!this.audioContext) return;
        
        // Convert Int16 audio data to Float32
        const int16Array = new Int16Array(audioData.buffer);
        const float32Array = new Float32Array(int16Array.length);
        for (let i = 0; i < int16Array.length; i++) {
            float32Array[i] = int16Array[i] / 32768.0 * this.currentVolume;
        }
        
        this.audioBuffer.push(float32Array);
        
        // Limit buffer size to prevent memory issues
        if (this.audioBuffer.length > 50) {
            this.audioBuffer.shift();
        }
    }
    
    startAudioPlayback() {
        if (!this.audioContext || this.audioPlaying) return;
        this.audioPlaying = true;
        
        const playNext = () => {
            if (!this.audioPlaying || this.audioBuffer.length === 0) {
                // Schedule next check
                setTimeout(playNext, 10);
                return;
            }
            
            const audioData = this.audioBuffer.shift();
            const buffer = this.audioContext.createBuffer(2, audioData.length / 2, this.audioContext.sampleRate);
            
            // Deinterleave stereo
            const left = buffer.getChannelData(0);
            const right = buffer.getChannelData(1);
            for (let i = 0; i < audioData.length; i += 2) {
                left[i / 2] = audioData[i];
                right[i / 2] = audioData[i + 1];
            }
            
            const source = this.audioContext.createBufferSource();
            source.buffer = buffer;
            source.connect(this.audioContext.destination);
            source.onended = playNext;
            source.start(0);
        };
        
        playNext();
    }
    
    handleMessage(msg) {
        switch (msg.type) {
            case 'auth_success':
                this.onAuthSuccess();
                break;
            case 'command_result':
                this.addMessage(msg.result, 'assistant');
                break;
            case 'command_error':
                this.addMessage(`Error: ${msg.error}`, 'error');
                break;
            case 'approval_request':
                this.showApproval(msg.tool, msg.args);
                break;
            case 'error':
                this.addMessage(`Error: ${msg.message}`, 'error');
                break;
            case 'pong':
                break;
            case 'stream_state':
                this.updateStreamState(msg);
                break;
        }
    }
    
    updateStreamState(state) {
        this.streamPaused = state.paused;
        this.streamQuality = state.quality;
        this.streamScale = state.scale;
        this.audioEnabled = state.audio_enabled;
        this.audioAvailable = state.audio_available;
        
        this.updatePauseButtons();
        this.qualitySelect.value = this.streamQuality;
        
        if (this.audioAvailable) {
            this.muteBtn.style.display = 'flex';
            this.unmuteBtn.style.display = this.isMuted ? 'flex' : 'none';
            this.volumeSlider.style.display = 'block';
        } else {
            this.muteBtn.style.display = 'none';
            this.unmuteBtn.style.display = 'none';
            this.volumeSlider.style.display = 'none';
        }
    }
    
    handleStreamFrame(arrayBuffer) {
        const blob = new Blob([arrayBuffer], { type: 'image/jpeg' });
        const url = URL.createObjectURL(blob);
        this.streamImg.src = url;
        this.streamImg.onload = () => {
            this.streamImg.style.display = 'block';
            this.streamPlaceholder.style.display = 'none';
            URL.revokeObjectURL(url);
            this.applyTransform();
        };
        this.streamImg.onerror = () => {
            this.streamPlaceholder.style.display = 'flex';
            URL.revokeObjectURL(url);
        };
    }
    
    onAuthSuccess() {
        this.isAuthenticated = true;
        this.pairingScreen.classList.remove('active');
        this.pairingScreen.classList.add('hidden');
        this.mainScreen.classList.remove('hidden');
        this.mainScreen.classList.add('active');
        this.statusIndicator.classList.add('connected');
        this.connectionStatus.textContent = 'Connected';
        this.setConnecting(false);
        this.addMessage('Connected to LocalPilot AI. Send a command to begin.', 'assistant');
        
        // Request initial stream state
        this.requestStreamState();
    }
    
    requestStreamState() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'get_stream_state' }));
        }
    }
    
    showApproval(tool, args) {
        let text = `Tool: <strong>${tool}</strong><br>`;
        for (const [key, value] of Object.entries(args)) {
            const displayValue = typeof value === 'string' && value.length > 100
                ? value.substring(0, 100) + '...'
                : JSON.stringify(value);
            text += `${key}: ${displayValue}<br>`;
        }
        this.approvalText.innerHTML = text;
        this.approvalModal.classList.remove('hidden');
        
        return new Promise((resolve) => {
            this.pendingApprovalResolve = resolve;
        });
    }
    
    handleApproval(approved) {
        this.approvalModal.classList.add('hidden');
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'approval_response', approved }));
        }
        if (this.pendingApprovalResolve) {
            this.pendingApprovalResolve(approved);
            this.pendingApprovalResolve = null;
        }
    }
    
    sendCommand() {
        const command = this.commandInput.value.trim();
        if (!command) return;
        
        this.commandInput.value = '';
        this.addMessage(command, 'user');
        
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'command', command }));
        }
    }
    
    addMessage(text, type = 'assistant') {
        const div = document.createElement('div');
        div.className = `message ${type}`;
        div.textContent = text;
        this.chatMessages.appendChild(div);
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }
    
    showError(msg) {
        this.pairingError.textContent = msg;
        this.pairingError.classList.remove('hidden');
    }
    
    setConnecting(connecting) {
        this.connectBtn.disabled = connecting;
        this.connectBtn.textContent = connecting ? 'Connecting...' : 'Connect';
    }
    
    startPing() {
        this.pingInterval = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 30000);
    }
    
    stopPing() {
        if (this.pingInterval) {
            clearInterval(this.pingInterval);
            this.pingInterval = null;
        }
    }
    
    attemptReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.addMessage('Connection lost. Please reconnect.', 'error');
            this.disconnect();
            return;
        }
        
        this.reconnectAttempts++;
        this.connectionStatus.textContent = `Reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`;
        this.statusIndicator.classList.remove('connected');
        
        this.reconnectTimer = setTimeout(() => this.connectWebSocket(), 2000 * this.reconnectAttempts);
    }
    
    disconnect() {
        this.manualDisconnect = true;
        this.isAuthenticated = false;
        this.stopPing();
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.token = null;
        this.setConnecting(false);
        this.mainScreen.classList.remove('active');
        this.mainScreen.classList.add('hidden');
        this.pairingScreen.classList.remove('hidden');
        this.pairingScreen.classList.add('active');
        this.statusIndicator.classList.remove('connected');
        this.connectionStatus.textContent = 'Connecting...';
        this.streamImg.style.display = 'none';
        this.streamPlaceholder.style.display = 'flex';
        this.chatMessages.innerHTML = '';
        
        // Stop audio
        this.stopAudio();
    }
    
    // Stream control methods
    
    pauseStream() {
        this.streamPaused = true;
        this.updatePauseButtons();
        this.sendStreamControl('pause');
    }
    
    resumeStream() {
        this.streamPaused = false;
        this.updatePauseButtons();
        this.sendStreamControl('resume');
    }
    
    updatePauseButtons() {
        this.pauseBtn.classList.toggle('hidden', this.streamPaused);
        this.playBtn.classList.toggle('hidden', !this.streamPaused);
    }
    
    setQuality(quality) {
        this.streamQuality = quality;
        localStorage.setItem('localpilot_quality', quality);
        this.sendStreamControl('quality', { quality: this.getQualityValue(quality) });
    }
    
    getQualityValue(quality) {
        const qualityMap = {
            'auto': 70,
            '1080p': 85,
            '720p': 75,
            '480p': 65,
            '360p': 50
        };
        return qualityMap[quality] || 70;
    }
    
    toggleMute(muted) {
        this.isMuted = muted;
        this.muteBtn.classList.toggle('hidden', muted);
        this.unmuteBtn.classList.toggle('hidden', !muted);
        this.sendStreamControl('audio', { enabled: !muted });
    }
    
    setVolume(volume) {
        this.currentVolume = volume;
        localStorage.setItem('localpilot_volume', volume.toString());
        this.volumeSlider.value = volume * 100;
    }
    
    sendStreamControl(action, params = {}) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'stream_control', action, ...params }));
        }
    }
    
    // Fullscreen methods
    
    toggleFullscreen() {
        if (!this.isFullscreen) {
            this.enterFullscreen();
        } else {
            this.exitFullscreen();
        }
    }
    
    async enterFullscreen() {
        try {
            await this.streamWrapper.requestFullscreen();
        } catch (err) {
            console.warn('Fullscreen request failed:', err);
            // Fallback: simulate fullscreen
            this.simulateFullscreen(true);
        }
    }
    
    exitFullscreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            this.simulateFullscreen(false);
        }
    }
    
    simulateFullscreen(enter) {
        this.isFullscreen = enter;
        document.body.classList.toggle('fullscreen-active', enter);
        this.updateFullscreenButton();
    }
    
    onFullscreenChange() {
        this.isFullscreen = !!document.fullscreenElement;
        document.body.classList.toggle('fullscreen-active', this.isFullscreen);
        this.updateFullscreenButton();
    }
    
    updateFullscreenButton() {
        const icon = this.fullscreenBtn.querySelector('svg');
        if (this.isFullscreen) {
            icon.innerHTML = '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>';
        } else {
            icon.innerHTML = '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>';
        }
    }
    
    // Zoom and Pan methods
    
    applyTransform() {
        const transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoomLevel})`;
        this.streamImg.style.transform = transform;
        
        // Update zoom indicator
        const percent = Math.round(this.zoomLevel * 100);
        this.zoomIndicator.querySelector('#zoom-level').textContent = `${percent}%`;
        
        // Show zoom indicator briefly when not at 100%
        if (this.zoomLevel !== 1.0) {
            this.zoomIndicator.classList.remove('hidden');
        } else {
            this.zoomIndicator.classList.add('hidden');
        }
    }
    
    resetZoom() {
        this.zoomLevel = 1.0;
        this.panX = 0;
        this.panY = 0;
        this.applyTransform();
    }
    
    clampPan() {
        if (!this.streamImg.naturalWidth) return;
        
        const containerRect = this.streamContainer.getBoundingClientRect();
        const imgWidth = this.streamImg.naturalWidth * this.zoomLevel;
        const imgHeight = this.streamImg.naturalHeight * this.zoomLevel;
        
        const maxPanX = Math.max(0, (imgWidth - containerRect.width) / 2);
        const maxPanY = Math.max(0, (imgHeight - containerRect.height) / 2);
        
        this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
        this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
    }
    
    // Pointer events (mouse/pen)
    
    onPointerDown(e) {
        if (e.button !== 0) return; // Only left click
        if (this.zoomLevel > 1.0) {
            this.isDragging = true;
            this.streamImg.classList.add('dragging');
            this.lastTouchCenter = { x: e.clientX, y: e.clientY };
            e.preventDefault();
        }
    }
    
    onPointerMove(e) {
        if (!this.isDragging) return;
        
        const dx = e.clientX - this.lastTouchCenter.x;
        const dy = e.clientY - this.lastTouchCenter.y;
        
        this.panX += dx;
        this.panY += dy;
        this.clampPan();
        this.applyTransform();
        
        this.lastTouchCenter = { x: e.clientX, y: e.clientY };
        e.preventDefault();
    }
    
    onPointerUp(e) {
        this.isDragging = false;
        this.streamImg.classList.remove('dragging');
    }
    
    onWheel(e) {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const rect = this.streamContainer.getBoundingClientRect();
            const mouseX = e.clientX - rect.left - rect.width / 2;
            const mouseY = e.clientY - rect.top - rect.height / 2;
            
            const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
            this.setZoom(this.zoomLevel * zoomFactor, mouseX, mouseY);
        }
    }
    
    // Touch events (pinch zoom)
    
    onTouchStart(e) {
        if (e.touches.length === 2) {
            // Pinch zoom start
            this.lastTouchDistance = this.getTouchDistance(e.touches[0], e.touches[1]);
            this.lastTouchCenter = this.getTouchCenter(e.touches[0], e.touches[1]);
            e.preventDefault();
        } else if (e.touches.length === 1 && this.zoomLevel > 1.0) {
            // Pan start
            this.isDragging = true;
            this.streamImg.classList.add('dragging');
            this.lastTouchCenter = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            e.preventDefault();
        }
    }
    
    onTouchMove(e) {
        if (e.touches.length === 2) {
            // Pinch zoom
            const distance = this.getTouchDistance(e.touches[0], e.touches[1]);
            const center = this.getTouchCenter(e.touches[0], e.touches[1]);
            
            if (this.lastTouchDistance > 0) {
                const scale = distance / this.lastTouchDistance;
                const rect = this.streamContainer.getBoundingClientRect();
                const centerX = center.x - rect.left - rect.width / 2;
                const centerY = center.y - rect.top - rect.height / 2;
                
                this.setZoom(this.zoomLevel * scale, centerX, centerY);
            }
            
            this.lastTouchDistance = distance;
            this.lastTouchCenter = center;
            e.preventDefault();
        } else if (e.touches.length === 1 && this.isDragging) {
            // Pan
            const dx = e.touches[0].clientX - this.lastTouchCenter.x;
            const dy = e.touches[0].clientY - this.lastTouchCenter.y;
            
            this.panX += dx;
            this.panY += dy;
            this.clampPan();
            this.applyTransform();
            
            this.lastTouchCenter = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            e.preventDefault();
        }
    }
    
    onTouchEnd(e) {
        if (e.touches.length < 2) {
            this.lastTouchDistance = 0;
        }
        if (e.touches.length === 0) {
            this.isDragging = false;
            this.streamImg.classList.remove('dragging');
        }
    }
    
    getTouchDistance(touch1, touch2) {
        const dx = touch1.clientX - touch2.clientX;
        const dy = touch1.clientY - touch2.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    getTouchCenter(touch1, touch2) {
        return {
            x: (touch1.clientX + touch2.clientX) / 2,
            y: (touch1.clientY + touch2.clientY) / 2
        };
    }
    
    setZoom(newZoom, centerX = 0, centerY = 0) {
        newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, newZoom));
        
        if (newZoom === this.zoomLevel) return;
        
        // Calculate pan adjustment to zoom toward center point
        if (this.zoomLevel > 0) {
            const zoomRatio = newZoom / this.zoomLevel;
            this.panX = centerX - (centerX - this.panX) * zoomRatio;
            this.panY = centerY - (centerY - this.panY) * zoomRatio;
        }
        
        this.zoomLevel = newZoom;
        this.clampPan();
        this.applyTransform();
    }
    
    // Controls visibility
    
    showControls() {
        this.controlsVisible = true;
        this.header.classList.remove('hidden');
        this.footer.classList.remove('hidden');
        this.streamControls.classList.remove('hidden');
        
        if (this.controlsHideTimer) {
            clearTimeout(this.controlsHideTimer);
        }
        this.controlsHideTimer = setTimeout(() => this.hideControls(), 3000);
    }
    
    hideControlsDelayed() {
        if (this.controlsHideTimer) {
            clearTimeout(this.controlsHideTimer);
        }
        this.controlsHideTimer = setTimeout(() => this.hideControls(), 3000);
    }
    
    hideControls() {
        if (this.isFullscreen) {
            this.header.classList.add('hidden');
            this.footer.classList.add('hidden');
            this.streamControls.classList.add('hidden');
            this.controlsVisible = false;
        }
    }
    
    // Voice input
    
    startVoiceInput() {
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            this.addMessage('Voice input not supported in this browser', 'error');
            return;
        }
        
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new Recognition();
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        
        this.voiceBtn.style.background = 'var(--accent)';
        this.voiceBtn.style.color = '#000';
        
        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            this.commandInput.value = transcript;
            this.sendCommand();
        };
        
        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
        };
        
        recognition.onend = () => {
            this.voiceBtn.style.background = '';
            this.voiceBtn.style.color = '';
        };
        
        recognition.start();
    }
    
    // Audio playback
    
    stopAudio() {
        this.audioPlaying = false;
        this.audioBuffer = [];
        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.client = new LocalPilotClient();
});

// Prevent pull-to-refresh on mobile
document.body.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) {
        e.preventDefault();
    }
}, { passive: false });

// Prevent default touch behaviors on stream container
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.addEventListener('gestureend', (e) => e.preventDefault());