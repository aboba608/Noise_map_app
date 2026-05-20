import sqlite3
import os

DATABASE = 'noise.db'

def get_db():
    """Подключение к базе данных SQLite. Создаёт файл, если его нет."""
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row   # чтобы можно было обращаться по именам колонок
    return conn

def init_db():
    """Создаёт таблицу measurements, если её ещё нет."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS measurements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            noise_db REAL NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    conn.commit()
    conn.close()

def save_measurement(lat, lon, noise):
    """Сохраняет одно измерение в БД."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        'INSERT INTO measurements (latitude, longitude, noise_db) VALUES (?, ?, ?)',
        (lat, lon, noise)
    )
    conn.commit()
    last_id = cursor.lastrowid
    conn.close()
    return last_id

def get_all_measurements():
    """Возвращает все измерения из БД в виде списка словарей."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM measurements ORDER BY timestamp DESC')
    rows = cursor.fetchall()
    conn.close()
    # преобразуем sqlite3.Row в обычный dict
    return [dict(row) for row in rows]