/*
  ============================================================
  FIRMWARE ESP8266 – CLASIFICADOR DE RESIDUOS CON SERVO Y MQTT
  ============================================================

  LIBRERÍAS NECESARIAS (instalar desde el Gestor de Librerías del IDE de Arduino):
    - PubSubClient  (by Nick O'Leary)  → comunicación MQTT
    - Servo         (by Michael Margolis / Arduino) → control de servos

  BROKER MQTT:
    Usa el broker público gratuito de HiveMQ: broker.hivemq.com:1883
    No requiere registro ni contraseña.
    El mismo broker que usa la app móvil.

  TOPIC MQTT que escucha la ESP8266:
    reciclaje/clasificacion

  MENSAJES QUE ENTIENDE:
    "V" -> Orgánicos (Verde)         -> Activa Servo 1 (pin D1 / GPIO5)
    "B" -> Aprovechables (Blanca)    -> Activa Servo 2 (pin D2 / GPIO4)
    "N" -> No Aprovechables (Negra)  -> Activa Servo 3 (pin D3 / GPIO0)
    "R" -> Peligrosos (Roja)         -> Activa Servo 4 (pin D5 / GPIO14)

  ============================================================
  DIAGRAMA DE CONEXIONES
  ============================================================

  ESP8266 NodeMCU / ESP8266MOD:

    Pin 3.3V  ────── VCC del módulo regulador de voltaje (si usas uno)
    Pin GND   ────── GND compartido (ESP8266 + todos los servos)

    SERVO 1 (Orgánicos):
      Señal ──── D1 (GPIO5)
      VCC   ──── Fuente externa 5V    ← ¡NO conectar al ESP8266!
      GND   ──── GND compartido

    SERVO 2 (Aprovechables):
      Señal ──── D2 (GPIO4)
      VCC   ──── Fuente externa 5V
      GND   ──── GND compartido

    SERVO 3 (No Aprovechables):
      Señal ──── D3 (GPIO0)
      VCC   ──── Fuente externa 5V
      GND   ──── GND compartido

    SERVO 4 (Peligrosos):
      Señal ──── D5 (GPIO14)
      VCC   ──── Fuente externa 5V
      GND   ──── GND compartido

  ⚠️  IMPORTANTE: Los servos consumen mucha corriente.
      Nunca alimentes los servos directamente desde el pin 3.3V o 5V de la ESP8266.
      Usa una fuente externa de 5V (ej. un cargador USB con un adaptador,
      o un powerbank). Comparte el GND entre la fuente y la ESP8266.

  ============================================================
  NOTAS:
    - Ajusta WIFI_SSID y WIFI_PASSWORD con tus credenciales.
    - Puedes cambiar SERVO_OPEN_ANGLE y SERVO_CLOSE_ANGLE
      según el mecanismo físico de tu contenedor.
    - El servo abre la compuerta 3 segundos y luego vuelve a cerrar.
  ============================================================
*/

#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include <Servo.h>

// ─── Configuración WiFi ────────────────────────────────────────────────────
const char* WIFI_SSID     = "TU_WIFI_AQUI";
const char* WIFI_PASSWORD = "TU_CONTRASEÑA_WIFI";

// ─── Configuración MQTT ────────────────────────────────────────────────────
const char* MQTT_BROKER   = "broker.hivemq.com";
const int   MQTT_PORT     = 1883;
const char* MQTT_TOPIC    = "reciclaje/clasificacion";
const char* CLIENT_ID     = "esp8266_reciclaje";

// ─── Pines de los servos ───────────────────────────────────────────────────
const int PIN_SERVO_ORGANICOS        = 5;  // D1 → GPIO5
const int PIN_SERVO_APROVECHABLES    = 4;  // D2 → GPIO4
const int PIN_SERVO_NO_APROVECHABLES = 0;  // D3 → GPIO0
const int PIN_SERVO_PELIGROSOS       = 14; // D5 → GPIO14

// ─── Ángulos del servo ─────────────────────────────────────────────────────
const int SERVO_CLOSE_ANGLE = 0;    // compuerta cerrada
const int SERVO_OPEN_ANGLE  = 90;   // compuerta abierta
const int SERVO_OPEN_TIME_MS = 3000; // tiempo abierto en milisegundos

// ─── Objetos globales ──────────────────────────────────────────────────────
WiFiClient   wifiClient;
PubSubClient mqttClient(wifiClient);

Servo servoOrganicos;
Servo servoAprovechables;
Servo servoNoAprovechables;
Servo servoPeligrosos;

// ─── Funciones ─────────────────────────────────────────────────────────────

void connectWifi() {
  Serial.print("Conectando a WiFi: ");
  Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\n✓ WiFi conectado. IP: " + WiFi.localIP().toString());
}

void openServo(Servo& servo, const String& label, int pin) {
  Serial.println("┌─────────────────────────────────────────┐");
  Serial.println("│  ✅ SERVO ACTIVADO                       │");
  Serial.println("│  Categoría : " + label);
  Serial.println("│  Pin GPIO  : " + String(pin));
  Serial.println("│  Ángulo    : " + String(SERVO_CLOSE_ANGLE) + "° → " + String(SERVO_OPEN_ANGLE) + "° (abriendo)");
  Serial.println("└─────────────────────────────────────────┘");

  servo.write(SERVO_OPEN_ANGLE);
  delay(SERVO_OPEN_TIME_MS);
  servo.write(SERVO_CLOSE_ANGLE);

  Serial.println("  ↩ Servo regresó a posición cerrada (" + String(SERVO_CLOSE_ANGLE) + "°)");
  Serial.println();
}

// Callback llamado cuando llega un mensaje MQTT
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String message = "";
  for (unsigned int i = 0; i < length; i++) {
    message += (char)payload[i];
  }

  Serial.println();
  Serial.println("════════════════════════════════════════════");
  Serial.println("📩 Mensaje MQTT recibido");
  Serial.println("   Topic   : " + String(topic));
  Serial.println("   Mensaje : " + message);
  Serial.println("════════════════════════════════════════════");

  if (message == "V") {
    openServo(servoOrganicos, "🍃  Orgánicos (Verde)", PIN_SERVO_ORGANICOS);
  } else if (message == "B") {
    openServo(servoAprovechables, "♻  Aprovechables (Blanca)", PIN_SERVO_APROVECHABLES);
  } else if (message == "N") {
    openServo(servoNoAprovechables, "🗑  No Aprovechables (Negra)", PIN_SERVO_NO_APROVECHABLES);
  } else if (message == "R") {
    openServo(servoPeligrosos, "⚠  Peligrosos (Roja)", PIN_SERVO_PELIGROSOS);
  } else {
    Serial.println("⚠  Mensaje desconocido: '" + message + "'. Ningún servo activado.");
    Serial.println();
  }
}

void connectMqtt() {
  while (!mqttClient.connected()) {
    Serial.print("Conectando a broker MQTT...");

    if (mqttClient.connect(CLIENT_ID)) {
      Serial.println(" ✓ Conectado!");
      mqttClient.subscribe(MQTT_TOPIC);
      Serial.print("Suscrito al topic: ");
      Serial.println(MQTT_TOPIC);
    } else {
      Serial.print(" ✗ Error: ");
      Serial.print(mqttClient.state());
      Serial.println(" | Reintentando en 3s...");
      delay(3000);
    }
  }
}

// ─── Setup ─────────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== Clasificador de Residuos ESP8266 ===");

  // Adjuntar servos a sus pines y cerrar posición inicial
  servoOrganicos.attach(PIN_SERVO_ORGANICOS);
  servoAprovechables.attach(PIN_SERVO_APROVECHABLES);
  servoNoAprovechables.attach(PIN_SERVO_NO_APROVECHABLES);
  servoPeligrosos.attach(PIN_SERVO_PELIGROSOS);

  servoOrganicos.write(SERVO_CLOSE_ANGLE);
  servoAprovechables.write(SERVO_CLOSE_ANGLE);
  servoNoAprovechables.write(SERVO_CLOSE_ANGLE);
  servoPeligrosos.write(SERVO_CLOSE_ANGLE);

  connectWifi();

  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);

  connectMqtt();
}

// ─── Loop ──────────────────────────────────────────────────────────────────
void loop() {
  // Reconectar si se pierde la conexión MQTT
  if (!mqttClient.connected()) {
    connectMqtt();
  }
  mqttClient.loop();
}
