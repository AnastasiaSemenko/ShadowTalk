// UI Controller

class UIController {
    constructor() {
        this.elements = {
            fingerprintValue: document.getElementById('fingerprintValue'),
            statusIndicator: document.getElementById('statusIndicator'),
            roleDisplay: document.getElementById('roleDisplay'),
            publicKeyContent: document.getElementById('publicKeyContent'),
            publicKeyDisplay: document.getElementById('publicKeyDisplay'),
            qrContainer: document.getElementById('qrContainer'),
            qrcode: document.getElementById('qrcode'),
            offerInputArea: document.getElementById('offerInputArea'),
            offerInput: document.getElementById('offerInput'),
            answerInputArea: document.getElementById('answerInputArea'),
            answerInput: document.getElementById('answerInput'),
            chatMessages: document.getElementById('chatMessages'),
            messageInput: document.getElementById('messageInput'),
            sendButton: document.getElementById('sendButton'),
            logArea: document.getElementById('logArea')
        };

        this.qrCodeInstance = null;
        this.isConnected = false;
    }

    // Обновить отпечаток
    updateFingerprint(fingerprint) {
        this.elements.fingerprintValue.textContent = fingerprint || 'Загрузка...';
    }

    // Обновить публичный ключ
    updatePublicKey(key) {
        this.elements.publicKeyContent.textContent = key || 'Загрузка...';
    }

    // Обновить статус
    updateStatus(status, role) {
        const indicator = this.elements.statusIndicator;
        indicator.className = 'status-indicator';

        switch(status) {
            case 'connected':
                indicator.classList.add('status-connected');
                indicator.innerHTML = '🟢 Подключено';
                this.isConnected = true;
                this.elements.messageInput.disabled = false;
                this.elements.sendButton.disabled = false;
                break;
            case 'connecting':
                indicator.classList.add('status-connecting');
                indicator.innerHTML = '🟡 Подключение...';
                this.isConnected = false;
                this.elements.messageInput.disabled = true;
                this.elements.sendButton.disabled = true;
                break;
            case 'disconnected':
            default:
                indicator.classList.add('status-disconnected');
                indicator.innerHTML = '⚪ Не подключено';
                this.isConnected = false;
                this.elements.messageInput.disabled = true;
                this.elements.sendButton.disabled = true;
                break;
        }

        if (role) {
            this.elements.roleDisplay.textContent = `Роль: ${role}`;
        }
    }

    // Показать/скрыть QR код
    toggleQR(show, data) {
        if (show && data) {
            this.elements.qrContainer.classList.remove('hidden');
            // Создаем QR код
            if (this.qrCodeInstance) {
                this.qrCodeInstance.clear();
                this.qrCodeInstance.makeCode(data);
            } else {
                this.qrCodeInstance = new QRCode(this.elements.qrcode, {
                    text: data,
                    width: 200,
                    height: 200,
                    colorDark: "#000000",
                    colorLight: "#ffffff",
                    correctLevel: QRCode.CorrectLevel.H
                });
            }
        } else {
            this.elements.qrContainer.classList.add('hidden');
        }
    }

    // Показать/скрыть поле ввода offer
    toggleOfferInput(show) {
        if (show) {
            this.elements.offerInputArea.classList.remove('hidden');
        } else {
            this.elements.offerInputArea.classList.add('hidden');
            this.elements.offerInput.value = '';
        }
    }

    // Показать/скрыть поле ввода answer
    toggleAnswerInput(show) {
        if (show) {
            this.elements.answerInputArea.classList.remove('hidden');
        } else {
            this.elements.answerInputArea.classList.add('hidden');
            this.elements.answerInput.value = '';
        }
    }

    // Добавить сообщение в чат
    addMessage(text, type = 'received') {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;

        const timestamp = new Date().toLocaleTimeString();
        messageDiv.innerHTML = `
            ${text}
            <span class="timestamp">${timestamp}</span>
        `;

        this.elements.chatMessages.appendChild(messageDiv);
        this.elements.chatMessages.scrollTop = this.elements.chatMessages.scrollHeight;
    }

    // Добавить системное сообщение
    addSystemMessage(text) {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system';
        messageDiv.textContent = text;
        this.elements.chatMessages.appendChild(messageDiv);
        this.elements.chatMessages.scrollTop = this.elements.chatMessages.scrollHeight;
    }

    // Добавить лог
    addLog(message, type = 'info') {
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        const timestamp = new Date().toLocaleTimeString();
        logEntry.textContent = `[${timestamp}] ${message}`;
        this.elements.logArea.appendChild(logEntry);
        this.elements.logArea.scrollTop = this.elements.logArea.scrollHeight;
    }

    // Получить введенное сообщение
    getMessageInput() {
        const message = this.elements.messageInput.value.trim();
        this.elements.messageInput.value = '';
        return message;
    }

    // Получить offer из поля ввода
    getOfferInput() {
        return this.elements.offerInput.value.trim();
    }

    // Получить answer из поля ввода
    getAnswerInput() {
        return this.elements.answerInput.value.trim();
    }

    // Очистить чат
    clearChat() {
        this.elements.chatMessages.innerHTML = '';
    }

    // Показать уведомление
    showNotification(message, type = 'info') {
        // Можно использовать браузерные уведомления
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('ML-KEM Chat', {
                body: message,
                icon: '🔐'
            });
        }
        this.addLog(`📢 ${message}`, type);
    }

    // Запросить разрешение на уведомления
    requestNotificationPermission() {
        if ('Notification' in window) {
            Notification.requestPermission();
        }
    }
}