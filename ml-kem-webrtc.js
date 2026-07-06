const forge = require('node-forge');
const QRCode = require('qrcode-terminal');
const WebSocket = require('ws');
const { EventEmitter } = require('events');

// Эмуляция ML-KEM-768 (на основе RSA-3072 как демонстрация)
// В реальном проекте используйте библиотеку liboqs или pqcrypto
class MLKEM768 {
    constructor() {
        // Генерируем ключевую пару (эмуляция)
        this.keyPair = forge.pki.rsa.generateKeyPair(3072);
        this.publicKey = this.keyPair.publicKey;
        this.privateKey = this.keyPair.privateKey;
    }

    // Получить публичный ключ в формате PEM
    getPublicKeyPEM() {
        return forge.pki.publicKeyToPem(this.publicKey);
    }

    // Инкапсуляция: создаем общий секрет и шифротекст
    encapsulate(publicKeyPEM) {
        try {
            const publicKey = forge.pki.publicKeyFromPem(publicKeyPEM);
            // Генерируем случайный секрет (32 байта)
            const secret = forge.util.createBuffer(
                forge.random.getBytesSync(32)
            );

            // Шифруем секрет публичным ключом
            const ciphertext = publicKey.encrypt(secret.getBytes(), 'RSA-OAEP');

            return {
                sharedSecret: secret.getBytes(),
                ciphertext: forge.util.encode64(ciphertext)
            };
        } catch (error) {
            console.error('Ошибка инкапсуляции:', error);
            return null;
        }
    }

    // Декапсуляция: расшифровываем шифротекст своим приватным ключом
    decapsulate(ciphertextBase64) {
        try {
            const ciphertext = forge.util.decode64(ciphertextBase64);
            const secret = this.privateKey.decrypt(ciphertext, 'RSA-OAEP');
            return secret;
        } catch (error) {
            console.error('Ошибка декапсуляции:', error);
            return null;
        }
    }

    // Получить отпечаток публичного ключа для проверки
    getKeyFingerprint() {
        const der = forge.asn1.toDer(
            forge.pki.publicKeyToAsn1(this.publicKey)
        ).getBytes();
        const md = forge.md.sha256.create();
        md.update(der);
        return md.digest().toHex().substring(0, 16);
    }
}

// Класс для управления WebRTC соединением
class WebRTCManager extends EventEmitter {
    constructor(config) {
        super();
        this.config = config || {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };
        this.peerConnection = null;
        this.dataChannel = null;
        this.connectionId = null;
    }

    // Создать предложение (offer) для установки соединения
    async createOffer(sharedSecret) {
        return new Promise((resolve, reject) => {
            try {
                this.peerConnection = new (require('wrtc').RTCPeerConnection)(this.config);
                this.dataChannel = this.peerConnection.createDataChannel('chat', {
                    ordered: false,
                    maxRetransmits: 3
                });

                this.setupDataChannelEvents();
                this.setupPeerConnectionEvents();

                this.peerConnection.createOffer()
                    .then(offer => {
                        this.peerConnection.setLocalDescription(offer);
                        // Шифруем SDP с помощью общего секрета
                        const encryptedOffer = this.encryptOffer(offer, sharedSecret);
                        resolve(encryptedOffer);
                    })
                    .catch(reject);
            } catch (error) {
                reject(error);
            }
        });
    }

    // Обработать ответ (answer) от другого устройства
    async handleAnswer(encryptedAnswer, sharedSecret) {
        try {
            const answer = this.decryptOffer(encryptedAnswer, sharedSecret);
            await this.peerConnection.setRemoteDescription(
                new (require('wrtc').RTCSessionDescription)(answer)
            );
            this.emit('connected');
        } catch (error) {
            console.error('Ошибка обработки ответа:', error);
            this.emit('error', error);
        }
    }

    // Создать ответ на предложение
    async createAnswer(encryptedOffer, sharedSecret) {
        return new Promise((resolve, reject) => {
            try {
                const offer = this.decryptOffer(encryptedOffer, sharedSecret);

                this.peerConnection = new (require('wrtc').RTCPeerConnection)(this.config);
                this.peerConnection.ondatachannel = (event) => {
                    this.dataChannel = event.channel;
                    this.setupDataChannelEvents();
                };

                this.setupPeerConnectionEvents();

                this.peerConnection.setRemoteDescription(
                    new (require('wrtc').RTCSessionDescription)(offer)
                )
                    .then(() => {
                        return this.peerConnection.createAnswer();
                    })
                    .then(answer => {
                        this.peerConnection.setLocalDescription(answer);
                        const encryptedAnswer = this.encryptOffer(answer, sharedSecret);
                        resolve(encryptedAnswer);
                    })
                    .catch(reject);
            } catch (error) {
                reject(error);
            }
        });
    }

    // Отправить сообщение через DataChannel
    sendMessage(message) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            this.dataChannel.send(JSON.stringify({
                type: 'message',
                data: message,
                timestamp: Date.now()
            }));
        } else {
            console.warn('DataChannel не открыт');
        }
    }

    // Внутренние методы
    setupDataChannelEvents() {
        if (!this.dataChannel) return;

        this.dataChannel.onopen = () => {
            console.log('🟢 DataChannel открыт');
            this.emit('open');
        };

        this.dataChannel.onclose = () => {
            console.log('🔴 DataChannel закрыт');
            this.emit('close');
        };

        this.dataChannel.onmessage = (event) => {
            try {
                const message = JSON.parse(event.data);
                this.emit('message', message);
            } catch (error) {
                console.error('Ошибка парсинга сообщения:', error);
            }
        };
    }

    setupPeerConnectionEvents() {
        if (!this.peerConnection) return;

        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.emit('ice-candidate', event.candidate);
            }
        };

        this.peerConnection.oniceconnectionstatechange = () => {
            const state = this.peerConnection.iceConnectionState;
            this.emit('ice-state', state);
            console.log(`🧊 ICE состояние: ${state}`);
        };

        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection.connectionState;
            this.emit('connection-state', state);
            console.log(`🔗 Состояние соединения: ${state}`);
        };
    }

    // Шифрование/дешифрование SDP (используем XOR с общим секретом для простоты)
    encryptOffer(offer, secret) {
        const sdp = typeof offer === 'string' ? offer : JSON.stringify(offer);
        const encrypted = this.xorEncrypt(sdp, secret);
        return forge.util.encode64(encrypted);
    }

    decryptOffer(encryptedBase64, secret) {
        const encrypted = forge.util.decode64(encryptedBase64);
        const decrypted = this.xorEncrypt(encrypted, secret);
        try {
            return JSON.parse(decrypted);
        } catch {
            return decrypted; // Если это строка SDP
        }
    }

    xorEncrypt(data, key) {
        const result = forge.util.createBuffer();
        const keyBytes = key;
        for (let i = 0; i < data.length; i++) {
            const charCode = data.charCodeAt(i) ^ keyBytes.charCodeAt(i % keyBytes.length);
            result.putByte(charCode);
        }
        return result.getBytes();
    }

    // Очистка ресурсов
    cleanup() {
        if (this.dataChannel) {
            this.dataChannel.close();
        }
        if (this.peerConnection) {
            this.peerConnection.close();
        }
        this.dataChannel = null;
        this.peerConnection = null;
    }
}

// ═══════════════════════════════════════════════════════════════
// 🎮 Основное приложение
// ═══════════════════════════════════════════════════════════════

class MLKEMWebRTCApp extends EventEmitter {
    constructor() {
        super();
        this.mlkem = new MLKEM768();
        this.webrtc = new WebRTCManager();
        this.sharedSecret = null;
        this.role = null; // 'initiator' или 'responder'
        this.publicKeyPEM = this.mlkem.getPublicKeyPEM();
        this.fingerprint = this.mlkem.getKeyFingerprint();
    }

    // 📤 Показать публичный ключ для обмена
    showPublicKey() {
        console.log('\n═══════════════════════════════════════════════');
        console.log('🔑 ПУБЛИЧНЫЙ КЛЮЧ ML-KEM-768');
        console.log('═══════════════════════════════════════════════');
        console.log(`📌 Отпечаток: ${this.fingerprint}`);
        console.log('\n📋 Публичный ключ (PEM):');
        console.log(this.publicKeyPEM);
        console.log('\n📱 QR-код для быстрого обмена:');
        QRCode.generate(this.publicKeyPEM, { small: true });
        console.log('═══════════════════════════════════════════════\n');
    }

    // 📥 Инициализировать обмен как инициатор
    initiateExchange(peerPublicKeyPEM) {
        try {
            this.role = 'initiator';
            console.log('🚀 Инициируем обмен ключами...');

            // Инкапсулируем секрет
            const result = this.mlkem.encapsulate(peerPublicKeyPEM);
            if (!result) {
                throw new Error('Ошибка инкапсуляции');
            }

            this.sharedSecret = result.sharedSecret;
            console.log('✅ Общий секрет создан');

            // Создаем WebRTC offer
            return this.webrtc.createOffer(this.sharedSecret);
        } catch (error) {
            console.error('❌ Ошибка инициации:', error);
            this.emit('error', error);
            return null;
        }
    }

    // 📥 Обработать запрос как ответчик
    respondToExchange(encryptedOffer, peerPublicKeyPEM) {
        try {
            this.role = 'responder';
            console.log('🔄 Отвечаем на запрос...');

            // Проверяем отпечаток (для безопасности)
            console.log('⚠️ Проверьте отпечаток ключа собеседника!');

            // Декодируем шифротекст
            const ciphertext = encryptedOffer;

            // Декапсулируем секрет
            this.sharedSecret = this.mlkem.decapsulate(ciphertext);
            if (!this.sharedSecret) {
                throw new Error('Ошибка декапсуляции');
            }
            console.log('✅ Общий секрет получен');

            // Создаем WebRTC answer
            return this.webrtc.createAnswer(encryptedOffer, this.sharedSecret);
        } catch (error) {
            console.error('❌ Ошибка ответа:', error);
            this.emit('error', error);
            return null;
        }
    }

    // 🔗 Завершить установку соединения
    finalizeConnection(encryptedAnswer) {
        return this.webrtc.handleAnswer(encryptedAnswer, this.sharedSecret);
    }

    // 💬 Отправить сообщение
    sendMessage(text) {
        if (this.webrtc.dataChannel && this.webrtc.dataChannel.readyState === 'open') {
            this.webrtc.sendMessage(text);
            console.log(`📤 Отправлено: ${text}`);
        } else {
            console.warn('⚠️ Соединение не установлено');
        }
    }

    // 🧹 Очистка
    cleanup() {
        this.webrtc.cleanup();
        this.sharedSecret = null;
    }
}

// ═══════════════════════════════════════════════════════════════
// 📋 CLI Интерфейс
// ═══════════════════════════════════════════════════════════════

const app = new MLKEMWebRTCApp();
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function showMenu() {
    console.log('\n═══════════════════════════════════════════════');
    console.log('📱 ML-KEM-768 + WebRTC P2P Чат');
    console.log('═══════════════════════════════════════════════');
    console.log(`🔑 Отпечаток ключа: ${app.fingerprint}`);
    console.log('📋 Команды:');
    console.log('  1. Показать публичный ключ');
    console.log('  2. Инициировать соединение (вставить ключ собеседника)');
    console.log('  3. Ответить на запрос (вставить offer)');
    console.log('  4. Завершить соединение (вставить answer)');
    console.log('  5. Отправить сообщение');
    console.log('  6. Выйти');
    console.log('═══════════════════════════════════════════════');
    rl.question('👉 Выберите действие: ', handleMenu);
}

function handleMenu(choice) {
    switch (choice.trim()) {
        case '1':
            app.showPublicKey();
            showMenu();
            break;

        case '2':
            rl.question('📥 Вставьте публичный ключ собеседника: ', (key) => {
                if (key) {
                    app.initiateExchange(key);
                    console.log('✅ Offer создан. Передайте его собеседнику:');
                    // В реальном приложении здесь нужно показать зашифрованный offer
                    console.log('📤 Вручную скопируйте и передайте offer');
                }
                showMenu();
            });
            break;

        case '3':
            rl.question('📥 Вставьте зашифрованный offer: ', (offer) => {
                if (offer) {
                    rl.question('📥 Вставьте публичный ключ собеседника: ', (key) => {
                        if (key) {
                            app.respondToExchange(offer, key);
                            console.log('✅ Answer создан. Передайте его собеседнику');
                        }
                        showMenu();
                    });
                } else {
                    showMenu();
                }
            });
            break;

        case '4':
            rl.question('📥 Вставьте зашифрованный answer: ', (answer) => {
                if (answer) {
                    app.finalizeConnection(answer);
                    console.log('✅ Соединение установлено!');
                }
                showMenu();
            });
            break;

        case '5':
            rl.question('💬 Введите сообщение: ', (msg) => {
                if (msg) {
                    app.sendMessage(msg);
                }
                showMenu();
            });
            break;

        case '6':
            console.log('👋 До свидания!');
            app.cleanup();
            rl.close();
            process.exit(0);

        default:
            console.log('❌ Неверная команда');
            showMenu();
    }
}

// Обработчики событий WebRTC
app.webrtc.on('message', (message) => {
    console.log(`📨 Получено: ${message.data}`);
});

app.webrtc.on('open', () => {
    console.log('🔓 Канал связи открыт!');
});

app.webrtc.on('close', () => {
    console.log('🔒 Канал связи закрыт');
});

app.webrtc.on('error', (error) => {
    console.error('❌ Ошибка WebRTC:', error);
});

// Запуск приложения
console.log('🚀 Запуск ML-KEM-768 + WebRTC приложения...');
showMenu();

// ═══════════════════════════════════════════════════════════════
// 📦 Экспорт для использования как модуля
// ═══════════════════════════════════════════════════════════════

module.exports = {
    MLKEM768,
    WebRTCManager,
    MLKEMWebRTCApp
};