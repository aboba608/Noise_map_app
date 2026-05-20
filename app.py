from flask import Flask, render_template, request, jsonify
from models import init_db, save_measurement, get_all_measurements

app = Flask(__name__)

# Инициализируем базу данных при старте приложения
init_db()

@app.route('/')
def index():
    """Главная страница с картой и микрофоном."""
    return render_template('index.html')

@app.route('/api/measurements', methods=['POST'])
def add_measurement():
    """
    Принимает JSON с измерениями и сохраняет в БД.
    Ожидаемый формат: {"lat": 55.75, "lon": 37.61, "noise_db": 65.2}
    """
    data = request.get_json()
    if not data:
        return jsonify({"error": "Неверный формат данных. Ожидался JSON."}), 400

    lat = data.get('lat')
    lon = data.get('lon')
    noise = data.get('noise_db')

    # Простая проверка наличия всех полей
    if lat is None or lon is None or noise is None:
        return jsonify({"error": "Отсутствуют поля lat, lon или noise_db"}), 400

    record_id = save_measurement(lat, lon, noise)
    return jsonify({"message": "Измерение сохранено", "id": record_id}), 201

@app.route('/api/measurements', methods=['GET'])
def get_measurements():
    """Возвращает все измерения из БД в виде JSON-списка."""
    measurements = get_all_measurements()
    return jsonify(measurements)

if __name__ == '__main__':
    # Запускаем сервер на локальном хосте, порт 5000
    app.run(debug=True, host='0.0.0.0', port=5000)