// Main Application

// Инициализация компонентов
const mlkem = new MLKEM768();
const webrtc = new WebRTCManager();
const ui = new UIController();

let sharedSecret = null;
let currentRole = null;
let pendingOffer = null;
let pendingAnswer = null;

// Инициализация приложения
async function initApp() {
    ui.addLog('🟢 Инициализация ML-KEM-768...', 'info');

    // Ждем готовности ключей
    mlkem.onReady = async () => {
        const publicKey = await mlkem.getPublicKeyBase64();
        ui.updatePublicKey(publicKey);
        ui.updateFingerprint(mlkem.fingerprint);
        ui.addLog('✅ Ключи ML-KEM-768 готовы', 'success');
        ui.addLog(`🔑 Отпечаток: ${mlkem.fingerprint}`, 'info');

        // Запрос разрешения на уведомления
        ui.requestNotificationPermission();
    };

    // Если ключи уже готовы
    if (mlkem.isReady) {
        mlkem.onReady();
    }

    // Настройка WebRTC
    webrtc.onConnectionStateChange = (state) => {
        const status = state === 'connected' ? 'connected' :
            state === 'connecting' ? 'connecting' : 'disconnected';
        ui.updateStatus(status, currentRole);

        if (state === 'connected') {
            ui.addLog('🔗 WebRTC соединение установлено!', 'success');
            ui.addSystemMessage('✅ Соединение установлено! Теперь можно общаться.');
            ui.showNotification('Соединение установлено!');
        } else if (state === 'disconnected') {
            ui.addLog('🔌 WebRTC соединение разорвано', 'error');
            ui.addSystemMessage('🔌 Соединение разорвано');
        }
    };

    webrtc.onDataChannelOpen = () => {
        ui.addLog('📡 DataChannel открыт', 'success');
        ui.updateStatus('connected', currentRole);
        ui.addSystemMessage('📡 Канал связи открыт');
        ui.showNotification('Канал связи открыт!');
    };

    webrtc.onDataChannelClose = () => {
        ui.addLog('📡 DataChannel закрыт', 'error');
        ui.updateStatus('disconnected', currentRole);
        ui.addSystemMessage('📡 Канал связи закрыт');
    };

    webrtc.onMessage = (message) => {
        if (message.type === 'message') {
            ui.addMessage(message.data, 'received');
            ui.showNotification(`Новое сообщение: ${message.data}`);
            ui.addLog(`📨 Получено: ${message.data}`, 'info');
        }
    };

    webrtc.onIceCandidate = (candidate) => {
        ui.addLog(`🧊 ICE кандидат: ${candidate.candidate}`, 'info');
    };

    ui.addLog('🚀 Приложение готово к работе', 'success');
}

// Глобальные функции для UI

// Копировать публичный ключ
async function copyPublicKey() {
    try {
        const publicKey = await mlkem.getPublicKeyBase64();
        await navigator.clipboard.writeText(publicKey);
        ui.addLog('📋 Публичный ключ скопирован в буфер обмена', 'success');
        ui.showNotification('Ключ скопирован!');
    } catch (error) {
        ui.addLog('❌ Ошибка копирования: ' + error.message, 'error');
        // Fallback: выделяем текст для ручного копирования
        const content = document.getElementById('publicKeyContent');
        const range = document.createRange();
        range.selectNode(content);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        ui.addLog('📋 Выделите текст для копирования', 'info');
    }
}

// Показать QR код
function showQR() {
    const publicKey = document.getElementById('publicKeyContent').textContent;
    if (publicKey && publicKey !== 'Загрузка...') {
        ui.toggleQR(true, publicKey);
        ui.addLog('📱 QR код отображен', 'info');
    } else {
        ui.addLog('❌ Нет ключа для отображения', 'error');
    }
}

// Скрыть QR код
function hideQR() {
    ui.toggleQR(false);
}

// Генерировать новые ключи
async function generateNewKeys() {
    if (webrtc.getState() === 'connected') {
        if (!confirm('Соединение активно. Генерация новых ключей разорвет его. Продолжить?')) {
            return;
        }
    }

    ui.addLog('🔄 Генерация новых ключей...', 'info');
    webrtc.close();
    sharedSecret = null;
    currentRole = null;
    ui.updateStatus('disconnected');
    ui.clearChat();
    ui.addSystemMessage('🔄 Сгенерированы новые ключи');

    // Перегенерируем ключи
    await mlkem.generateKeyPair();
    mlkem.onReady = async () => {
        const publicKey = await mlkem.getPublicKeyBase64();
        ui.updatePublicKey(publicKey);
        ui.updateFingerprint(mlkem.fingerprint);
        ui.addLog('✅ Новые ключи сгенерированы', 'success');
    };

    if (mlkem.isReady) {
        mlkem.onReady();
    }
}

// Инициировать соединение
async function initiateConnection() {
    if (!mlkem.isReady) {
        ui.addLog('⏳ Ключи еще не готовы, подождите...', 'error');
        return;
    }

    const peerPublicKey = prompt('Вставьте публичный ключ собеседника:');
    if (!peerPublicKey) {
        ui.addLog('❌ Ключ не введен', 'error');
        return;
    }

    try {
        ui.addLog('🚀 Инициируем обмен ключами...', 'info');
        currentRole = 'Инициатор';
        ui.updateStatus('connecting', currentRole);

        // Инкапсуляция
        const result = await mlkem.encapsulate(peerPublicKey);
        sharedSecret = result.sharedSecret;
        const ciphertext = result.ciphertext;

        ui.addLog('✅ Общий секрет создан', 'success');
        ui.addLog(`📦 Шифротекст создан: ${ciphertext.substring(0, 50)}...`, 'info');

        // Создаем WebRTC offer
        const offer = await webrtc.createOffer();
        const offerString = JSON.stringify(offer);

        // Шифруем offer общим секретом
        const encryptedOffer = mlkem.encryptSDP(offerString, sharedSecret);

        ui.addLog('📤 Offer создан и зашифрован', 'success');
        ui.addSystemMessage('📤 Offer создан. Передайте его собеседнику.');

        // Показываем offer пользователю
        const fullMessage = `Зашифрованный Offer:\n${encryptedOffer}\n\nШифротекст для собеседника:\n${ciphertext}`;
        prompt('📤 Скопируйте и отправьте собеседнику:', fullMessage);

        ui.addLog('📋 Данные скопированы для отправки', 'info');

        // Открываем поле для ввода answer
        ui.toggleAnswerInput(true);
        ui.addLog('⏳ Ожидание Answer от собеседника...', 'info');

        pendingOffer = encryptedOffer;

    } catch (error) {
        ui.addLog('❌ Ошибка инициации: ' + error.message, 'error');
        ui.updateStatus('disconnected');
    }
}

// Показать поле ввода offer
function showOfferInput() {
    ui.toggleOfferInput(true);
    ui.toggleAnswerInput(false);
    ui.addLog('📥 Введите Offer для ответа', 'info');
}

// Показать поле ввода answer
function showAnswerInput() {
    ui.toggleAnswerInput(true);
    ui.toggleOfferInput(false);
    ui.addLog('📥 Введите Answer для завершения', 'info');
}

// Обработать offer (ответчик)
async function processOffer() {
    if (!mlkem.isReady) {
        ui.addLog('⏳ Ключи еще не готовы, подождите...', 'error');
        return;
    }

    const encryptedOffer = ui.getOfferInput();
    if (!encryptedOffer) {
        ui.addLog('❌ Offer не введен', 'error');
        return;
    }

    try {
        ui.addLog('🔄 Обработка Offer...', 'info');
        currentRole = 'Ответчик';
        ui.updateStatus('connecting', currentRole);

        // Получаем шифротекст от собеседника
        const ciphertext = prompt('Введите шифротекст от собеседника:');
        if (!ciphertext) {
            ui.addLog('❌ Шифротекст не введен', 'error');
            return;
        }

        // Декапсуляция
        sharedSecret = await mlkem.decapsulate(ciphertext);
        ui.addLog('✅ Общий секрет получен', 'success');

        // Дешифруем offer
        const offerString = mlkem.decryptSDP(encryptedOffer, sharedSecret);
        const offer = JSON.parse(offerString);

        ui.addLog('📥 Offer дешифрован', 'success');

        // Создаем ответ
        const answer = await webrtc.createAnswer(offer);
        const answerString = JSON.stringify(answer);

        // Шифруем answer
        const encryptedAnswer = mlkem.encryptSDP(answerString, sharedSecret);

        ui.addLog('📤 Answer создан и зашифрован', 'success');
        ui.addSystemMessage('✅ Соединение установлено!');

        // Показываем answer пользователю
        prompt('📤 Скопируйте и отправьте собеседнику Answer:', encryptedAnswer);

        ui.addLog('✅ Обмен завершен, соединение установлено', 'success');
        ui.updateStatus('connected', currentRole);

        ui.toggleOfferInput(false);
        ui.toggleAnswerInput(false);

        // Добавляем сообщение о подключении
        ui.addSystemMessage('🔐 Соединение защищено ML-KEM-768');

    } catch (error) {
        ui.addLog('❌ Ошибка обработки Offer: ' + error.message, 'error');
        ui.updateStatus('disconnected');
    }
}

// Обработать answer (инициатор)
async function processAnswer() {
    const encryptedAnswer = ui.getAnswerInput();
    if (!encryptedAnswer) {
        ui.addLog('❌ Answer не введен', 'error');
        return;
    }

    try {
        ui.addLog('🔄 Обработка Answer...', 'info');

        // Дешифруем answer
        const answerString = mlkem.decryptSDP(encryptedAnswer, sharedSecret);
        const answer = JSON.parse(answerString);

        ui.addLog('📥 Answer дешифрован', 'success');

        // Завершаем соединение
        await webrtc.handleAnswer(answer);

        ui.addLog('✅ Соединение установлено!', 'success');
        ui.addSystemMessage('✅ Соединение установлено!');
        ui.updateStatus('connected', currentRole);

        ui.toggleAnswerInput(false);

        // Добавляем сообщение о подключении
        ui.addSystemMessage('🔐 Соединение защищено ML-KEM-768');

    } catch (error) {
        ui.addLog('❌ Ошибка обработки Answer: ' + error.message, 'error');
        ui.updateStatus('disconnected');
    }
}

// Отправить сообщение
function sendMessage() {
    const message = ui.getMessageInput();
    if (!message) return;

    if (webrtc.isChannelOpen()) {
        if (webrtc.sendMessage(message)) {
            ui.addMessage(message, 'sent');
            ui.addLog(`📤 Отправлено: ${message}`, 'info');
        } else {
            ui.addLog('❌ Ошибка отправки сообщения', 'error');
        }
    } else {
        ui.addLog('❌ Канал связи не открыт', 'error');
        ui.showNotification('Канал связи не открыт!');
    }
}

// Сброс соединения
function resetConnection() {
    if (!confirm('Сбросить соединение?')) return;

    webrtc.close();
    sharedSecret = null;
    currentRole = null;
    pendingOffer = null;
    pendingAnswer = null;

    ui.updateStatus('disconnected');
    ui.toggleOfferInput(false);
    ui.toggleAnswerInput(false);
    ui.clearChat();
    ui.addSystemMessage('🔄 Соединение сброшено');
    ui.addLog('🔄 Соединение сброшено', 'info');
}

// Обработка Enter в поле ввода
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('messageInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            sendMessage();
        }
    });
});

// Запуск приложения
initApp().then(() => {
    ui.addLog('🎯 Готово! Следуйте инструкции для установки соединения', 'success');
    ui.addSystemMessage('💡 Скопируйте свой публичный ключ и отправьте собеседнику');
});