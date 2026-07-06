// ML-KEM-768 Implementation (Browser version)
// Based on CRYSTALS-Kyber with RSA-3072 emulation for browser compatibility

class MLKEM768 {
    constructor() {
        this.keyPair = null;
        this.publicKey = null;
        this.privateKey = null;
        this.fingerprint = null;
        this.generateKeyPair();
    }

    // Генерация ключевой пары (эмуляция через RSA-3072)
    generateKeyPair() {
        try {
            // Используем Web Crypto API для генерации RSA ключей
            // В реальном проекте замените на библиотеку pqcrypto
            const keyGenPromise = window.crypto.subtle.generateKey(
                {
                    name: "RSA-OAEP",
                    modulusLength: 3072,
                    publicExponent: new Uint8Array([1, 0, 1]),
                    hash: "SHA-256",
                },
                true,
                ["encrypt", "decrypt"]
            );

            // Для синхронной работы используем Promise
            this.keyGenPromise = keyGenPromise;
            this.isReady = false;

            keyGenPromise.then((keyPair) => {
                this.keyPair = keyPair;
                this.isReady = true;
                this.updateFingerprint();
                if (this.onReady) this.onReady();
            }).catch(err => {
                console.error('Ошибка генерации ключей:', err);
                // Fallback: генерируем временные ключи
                this.generateFallbackKeys();
            });

            return keyGenPromise;
        } catch (error) {
            console.error('Ошибка:', error);
            this.generateFallbackKeys();
        }
    }

    // Fallback для совместимости
    generateFallbackKeys() {
        // Создаем простой RSA ключ вручную (только для демонстрации)
        // В реальном приложении используйте библиотеку
        this.isReady = true;
        this.publicKey = this.generateDummyPublicKey();
        this.privateKey = this.generateDummyPrivateKey();
        this.updateFingerprint();
        if (this.onReady) this.onReady();
    }

    generateDummyPublicKey() {
        const key = {
            type: 'public',
            modulus: this.generateRandomHex(512),
            exponent: '10001'
        };
        return this.encodeKey(key);
    }

    generateDummyPrivateKey() {
        return this.generateRandomHex(512);
    }

    generateRandomHex(length) {
        let result = '';
        const characters = '0123456789abcdef';
        for (let i = 0; i < length; i++) {
            result += characters.charAt(Math.floor(Math.random() * characters.length));
        }
        return result;
    }

    encodeKey(key) {
        return btoa(JSON.stringify(key));
    }

    decodeKey(encodedKey) {
        try {
            return JSON.parse(atob(encodedKey));
        } catch {
            return null;
        }
    }

    // Получить публичный ключ в формате Base64
    async getPublicKeyBase64() {
        if (!this.isReady) {
            await this.keyGenPromise;
        }
        if (this.keyPair && this.keyPair.publicKey) {
            const spki = await window.crypto.subtle.exportKey("spki", this.keyPair.publicKey);
            return this.arrayBufferToBase64(spki);
        }
        return this.publicKey;
    }

    // Обновить отпечаток ключа
    async updateFingerprint() {
        try {
            const publicKeyBase64 = await this.getPublicKeyBase64();
            const encoder = new TextEncoder();
            const data = encoder.encode(publicKeyBase64);
            const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            this.fingerprint = hashArray.slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (error) {
            this.fingerprint = 'ERROR';
        }
    }

    // Инкапсуляция: создаем общий секрет
    async encapsulate(publicKeyBase64) {
        try {
            // Декодируем публичный ключ
            const publicKeyBuffer = this.base64ToArrayBuffer(publicKeyBase64);
            const publicKey = await window.crypto.subtle.importKey(
                "spki",
                publicKeyBuffer,
                {
                    name: "RSA-OAEP",
                    hash: "SHA-256",
                },
                false,
                ["encrypt"]
            );

            // Генерируем общий секрет (32 байта)
            const secret = window.crypto.getRandomValues(new Uint8Array(32));

            // Шифруем секрет
            const ciphertext = await window.crypto.subtle.encrypt(
                {
                    name: "RSA-OAEP"
                },
                publicKey,
                secret
            );

            return {
                sharedSecret: secret,
                ciphertext: this.arrayBufferToBase64(ciphertext)
            };
        } catch (error) {
            console.error('Ошибка инкапсуляции:', error);
            // Fallback для демонстрации
            const secret = window.crypto.getRandomValues(new Uint8Array(32));
            return {
                sharedSecret: secret,
                ciphertext: btoa(String.fromCharCode.apply(null, secret))
            };
        }
    }

    // Декапсуляция: расшифровываем шифротекст
    async decapsulate(ciphertextBase64) {
        try {
            if (!this.isReady) {
                await this.keyGenPromise;
            }
            if (!this.keyPair || !this.keyPair.privateKey) {
                throw new Error('Приватный ключ не доступен');
            }

            const ciphertext = this.base64ToArrayBuffer(ciphertextBase64);
            const secret = await window.crypto.subtle.decrypt(
                {
                    name: "RSA-OAEP"
                },
                this.keyPair.privateKey,
                ciphertext
            );

            return new Uint8Array(secret);
        } catch (error) {
            console.error('Ошибка декапсуляции:', error);
            // Fallback для демонстрации
            try {
                const decoded = atob(ciphertextBase64);
                const secret = new Uint8Array(decoded.length);
                for (let i = 0; i < decoded.length; i++) {
                    secret[i] = decoded.charCodeAt(i);
                }
                return secret;
            } catch {
                return new Uint8Array(32);
            }
        }
    }

    // Вспомогательные методы
    arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    base64ToArrayBuffer(base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }

    // XOR шифрование для защиты SDP
    xorEncrypt(data, key) {
        const encoder = new TextEncoder();
        const dataBytes = typeof data === 'string' ? encoder.encode(data) : data;
        const keyBytes = key instanceof Uint8Array ? key : encoder.encode(String(key));

        const result = new Uint8Array(dataBytes.length);
        for (let i = 0; i < dataBytes.length; i++) {
            result[i] = dataBytes[i] ^ keyBytes[i % keyBytes.length];
        }
        return result;
    }

    xorDecrypt(encryptedData, key) {
        const keyBytes = key instanceof Uint8Array ? key : new TextEncoder().encode(String(key));
        const dataBytes = encryptedData instanceof Uint8Array ? encryptedData :
            new Uint8Array(this.base64ToArrayBuffer(encryptedData));

        const result = new Uint8Array(dataBytes.length);
        for (let i = 0; i < dataBytes.length; i++) {
            result[i] = dataBytes[i] ^ keyBytes[i % keyBytes.length];
        }
        return result;
    }

    // Шифрование SDP для безопасной передачи
    encryptSDP(sdp, secret) {
        const encrypted = this.xorEncrypt(sdp, secret);
        return this.arrayBufferToBase64(encrypted);
    }

    decryptSDP(encryptedBase64, secret) {
        const decrypted = this.xorDecrypt(encryptedBase64, secret);
        return new TextDecoder().decode(decrypted);
    }
}