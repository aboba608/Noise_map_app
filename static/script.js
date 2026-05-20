// Глобальные переменные для аудио
let audioContext = null;
let analyserNode = null;
let microphoneStream = null;
let animationId = null;
let currentDb = null; // последнее значение dB

// Геолокация
let currentLat = null;
let currentLon = null;

// Карта и слой маркеров
let map = null;
let markersLayer = null;

// DOM-элементы
const micButton = document.getElementById('micButton');
const dbValueSpan = document.getElementById('dbValue');
const saveButton = document.getElementById('saveButton');
const statusMessage = document.getElementById('statusMessage');

// ------------------ ГЕОЛОКАЦИЯ ------------------
function initGeolocation() {
    if (!navigator.geolocation) {
        updateStatus('Геолокация не поддерживается браузером', 'red');
        return;
    }
    updateStatus('Определение местоположения...', 'gray');

    navigator.geolocation.getCurrentPosition(
        (position) => {
            currentLat = position.coords.latitude;
            currentLon = position.coords.longitude;
            updateStatus('Местоположение получено', 'green');
            // После получения координат разблокируем кнопку, если есть микрофон и значение dB
            checkSaveButton();
            // Центрируем карту на пользователе
            if (map) {
                map.setView([currentLat, currentLon], 15);
            }
        },
        (error) => {
            console.error('Ошибка геолокации:', error);
            updateStatus('Не удалось получить координаты', 'red');
        },
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
        }
    );
}

// ------------------ МИКРОФОН (из Шага 3) ------------------
async function startMicrophone() {
    try {
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const sourceNode = audioContext.createMediaStreamSource(microphoneStream);
        analyserNode = audioContext.createAnalyser();
        analyserNode.fftSize = 256;
        sourceNode.connect(analyserNode);

        micButton.textContent = '⏹ Остановить микрофон';
        micButton.classList.remove('bg-blue-600', 'hover:bg-blue-700');
        micButton.classList.add('bg-red-600', 'hover:bg-red-700');
        updateStatus('Микрофон активен', 'green');
        updateNoiseLevel();
    } catch (error) {
        console.error('Ошибка микрофона:', error);
        updateStatus('Ошибка доступа к микрофону', 'red');
    }
}

function stopMicrophone() {
    if (microphoneStream) {
        microphoneStream.getTracks().forEach(track => track.stop());
        microphoneStream = null;
    }
    if (audioContext) {
        audioContext.close();
        audioContext = null;
        analyserNode = null;
    }
    if (animationId) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }
    currentDb = null;
    dbValueSpan.textContent = '--';
    micButton.textContent = '🎤 Запустить микрофон';
    micButton.classList.add('bg-blue-600', 'hover:bg-blue-700');
    micButton.classList.remove('bg-red-600', 'hover:bg-red-700');
    updateStatus('Микрофон остановлен', 'gray');
    checkSaveButton();
}

function updateNoiseLevel() {
    if (!analyserNode) return;
    const dataArray = new Uint8Array(analyserNode.fftSize);
    analyserNode.getByteTimeDomainData(dataArray);

    let sumSquares = 0;
    for (let i = 0; i < dataArray.length; i++) {
        const normalized = (dataArray[i] - 128) / 128;
        sumSquares += normalized * normalized;
    }
    const rms = Math.sqrt(sumSquares / dataArray.length);
    let db = 0;
    if (rms > 0) {
        db = 20 * Math.log10(rms) + 90;
    }
    currentDb = Math.max(0, Math.min(120, Math.round(db)));
    dbValueSpan.textContent = currentDb;
    checkSaveButton();
    animationId = requestAnimationFrame(updateNoiseLevel);
}

// Проверка, можно ли разблокировать кнопку сохранения
function checkSaveButton() {
    if (currentDb !== null && currentLat !== null && currentLon !== null && microphoneStream) {
        saveButton.disabled = false;
    } else {
        saveButton.disabled = true;
    }
}

// ------------------ КАРТА И МАРКЕРЫ ------------------
function initMap() {
    map = L.map('map').setView([51.505, -0.09], 13); // Лондон по умолчанию, потом переставится
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);
    markersLayer = L.layerGroup().addTo(map);
    loadExistingMeasurements(); // загружаем маркеры с сервера
}

// Загрузка всех измерений с бэкенда и отображение на карте
async function loadExistingMeasurements() {
    try {
        const response = await fetch('/api/measurements');
        if (!response.ok) throw new Error('Ошибка загрузки');
        const data = await response.json();
        markersLayer.clearLayers();
        data.forEach(item => {
            addMarker(item.latitude, item.longitude, item.noise_db, item.timestamp);
        });
    } catch (err) {
        console.error('Не удалось загрузить измерения:', err);
    }
}

// Добавление одного маркера на карту
function addMarker(lat, lon, db, timestamp = null) {
    // Определяем цвет в зависимости от уровня шума (красный – высокий, зелёный – низкий)
    let color;
    if (db >= 80) color = '#ef4444';       // красный
    else if (db >= 60) color = '#f97316'; // оранжевый
    else if (db >= 40) color = '#eab308'; // жёлтый
    else color = '#22c55e';               // зелёный

    const marker = L.circleMarker([lat, lon], {
        radius: 10,
        fillColor: color,
        color: '#fff',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.8
    });

    const popupText = `
        <b>Уровень шума:</b> ${db} dB<br>
        <b>Координаты:</b> ${lat.toFixed(5)}, ${lon.toFixed(5)}<br>
        ${timestamp ? `<b>Время:</b> ${new Date(timestamp).toLocaleString()}` : ''}
    `;
    marker.bindPopup(popupText);
    markersLayer.addLayer(marker);
}

// ------------------ ОТПРАВКА НА СЕРВЕР ------------------
async function saveMeasurement() {
    if (currentDb === null || currentLat === null || currentLon === null) {
        alert('Нет данных для сохранения');
        return;
    }
    const payload = {
        lat: currentLat,
        lon: currentLon,
        noise_db: currentDb
    };
    try {
        updateStatus('Сохранение...', 'yellow');
        const response = await fetch('/api/measurements', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || 'Ошибка сохранения');
        }
        const result = await response.json();
        console.log('Сохранено:', result);
        // Добавляем маркер на карту локально
        addMarker(currentLat, currentLon, currentDb, new Date().toISOString());
        updateStatus('Измерение сохранено и добавлено на карту!', 'green');
    } catch (error) {
        console.error('Ошибка отправки:', error);
        updateStatus('Ошибка: ' + error.message, 'red');
    }
}

// ------------------ ВСПОМОГАТЕЛЬНЫЕ ------------------
function updateStatus(message, color = 'gray') {
    statusMessage.textContent = message;
    // классы Tailwind для цвета текста
    const colorMap = {
        green: 'text-green-400',
        red: 'text-red-400',
        gray: 'text-gray-400',
        yellow: 'text-yellow-400'
    };
    statusMessage.className = `text-center text-sm min-h-[24px] ${colorMap[color] || 'text-gray-400'}`;
}

// ------------------ ОБРАБОТЧИКИ ------------------
micButton.addEventListener('click', () => {
    if (microphoneStream) {
        stopMicrophone();
    } else {
        startMicrophone();
    }
});

saveButton.addEventListener('click', saveMeasurement);

// ------------------ ИНИЦИАЛИЗАЦИЯ ------------------
window.addEventListener('DOMContentLoaded', () => {
    initMap();
    initGeolocation();
});