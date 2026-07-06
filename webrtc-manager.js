// WebRTC Manager with ML-KEM integration

class WebRTCManager {
    constructor(config) {
        this.config = config || {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' }
            ]
        };
        this.peerConnection = null;
        this.dataChannel = null;
        this.isInitiator = false;
        this.connectionState = 'disconnected';
        this.onMessage = null;
        this.onConnectionStateChange = null;
        this.onDataChannelOpen = null;
        this.onDataChannelClose = null;
        this.onIceCandidate = null;
    }

    // Создать предложение (offer)
    async createOffer() {
        return new Promise((resolve, reject) => {
            try {
                this.peerConnection = new RTCPeerConnection(this.config);
                this.isInitiator = true;
                this.setupPeerConnection();

                // Создаем DataChannel
                this.dataChannel = this.peerConnection.createDataChannel('chat', {
                    ordered: false,
                    maxRetransmits: 3
                });
                this.setupDataChannel();

                // Создаем offer
                this.peerConnection.createOffer({
                    offerToReceiveAudio: false,
                    offerToReceiveVideo: false
                })
                    .then(offer => {
                        this.peerConnection.setLocalDescription(offer);
                        resolve(offer);
                    })
                    .catch(reject);
            } catch (error) {
                reject(error);
            }
        });
    }

    // Создать ответ (answer)
    async createAnswer(offer) {
        return new Promise((resolve, reject) => {
            try {
                this.peerConnection = new RTCPeerConnection(this.config);
                this.isInitiator = false;
                this.setupPeerConnection();

                // Обрабатываем DataChannel от offer
                this.peerConnection.ondatachannel = (event) => {
                    this.dataChannel = event.channel;
                    this.setupDataChannel();
                };

                // Устанавливаем удаленное описание
                this.peerConnection.setRemoteDescription(offer)
                    .then(() => {
                        return this.peerConnection.createAnswer();
                    })
                    .then(answer => {
                        this.peerConnection.setLocalDescription(answer);
                        resolve(answer);
                    })
                    .catch(reject);
            } catch (error) {
                reject(error);
            }
        });
    }

    // Обработать ответ (answer)
    async handleAnswer(answer) {
        try {
            await this.peerConnection.setRemoteDescription(answer);
            this.connectionState = 'connected';
            if (this.onConnectionStateChange) {
                this.onConnectionStateChange('connected');
            }
            return true;
        } catch (error) {
            console.error('Ошибка обработки ответа:', error);
            return false;
        }
    }

    // Настройка PeerConnection
    setupPeerConnection() {
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate && this.onIceCandidate) {
                this.onIceCandidate(event.candidate);
            }
        };

        this.peerConnection.oniceconnectionstatechange = () => {
            const state = this.peerConnection.iceConnectionState;
            this.connectionState = state;
            if (this.onConnectionStateChange) {
                this.onConnectionStateChange(state);
            }
        };

        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection.connectionState;
            if (state === 'connected') {
                this.connectionState = 'connected';
                if (this.onConnectionStateChange) {
                    this.onConnectionStateChange('connected');
                }
            } else if (state === 'failed' || state === 'disconnected') {
                this.connectionState = 'disconnected';
                if (this.onConnectionStateChange) {
                    this.onConnectionStateChange('disconnected');
                }
            }
        };
    }

    // Настройка DataChannel
    setupDataChannel() {
        if (!this.dataChannel) return;

        this.dataChannel.onopen = () => {
            if (this.onDataChannelOpen) {
                this.onDataChannelOpen();
            }
        };

        this.dataChannel.onclose = () => {
            if (this.onDataChannelClose) {
                this.onDataChannelClose();
            }
        };

        this.dataChannel.onmessage = (event) => {
            if (this.onMessage) {
                try {
                    const message = JSON.parse(event.data);
                    this.onMessage(message);
                } catch (error) {
                    console.error('Ошибка парсинга сообщения:', error);
                }
            }
        };
    }

    // Отправить сообщение
    sendMessage(message) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            try {
                this.dataChannel.send(JSON.stringify({
                    type: 'message',
                    data: message,
                    timestamp: Date.now()
                }));
                return true;
            } catch (error) {
                console.error('Ошибка отправки:', error);
                return false;
            }
        } else {
            console.warn('DataChannel не открыт');
            return false;
        }
    }

    // Закрыть соединение
    close() {
        if (this.dataChannel) {
            this.dataChannel.close();
        }
        if (this.peerConnection) {
            this.peerConnection.close();
        }
        this.dataChannel = null;
        this.peerConnection = null;
        this.connectionState = 'disconnected';
    }

    // Получить состояние
    getState() {
        return this.connectionState;
    }

    // Проверить, открыт ли канал
    isChannelOpen() {
        return this.dataChannel && this.dataChannel.readyState === 'open';
    }

    // Добавить ICE кандидата (для сложных сетей)
    addIceCandidate(candidate) {
        if (this.peerConnection) {
            this.peerConnection.addIceCandidate(candidate);
        }
    }
}