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
        this.streamImg = document.getElementById('stream');
        this.streamPlaceholder = document.getElementById('stream-placeholder');
        this.chatMessages = document.getElementById('chat-messages');
        this.approvalModal = document.getElementById('approval-modal');
        this.approvalText = document.getElementById('approval-text');
        this.pendingApprovalResolve = null;
        this.qrScanner = null;
        this.currentCameraIndex = 0;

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
    }

    bindEvents() {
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
    }

    loadSavedConfig() {
        const savedUrl = localStorage.getItem('localpilot_server_url');
        if (savedUrl) this.serverUrlInput.value = savedUrl;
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

        // Populate manual fallback values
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
                    (errorMessage) => {
                        // ignore scan errors during continuous scanning
                    }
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
            this.ws.send(JSON.stringify({ type: 'auth', token: this.token }));
            this.startPing();
        };

        this.ws.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
                this.handleStreamFrame(event.data);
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
    }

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
}

document.addEventListener('DOMContentLoaded', () => {
    window.client = new LocalPilotClient();
});
