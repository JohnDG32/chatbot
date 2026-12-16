# Simple Ollama Chat

Un cliente de chat ligero y enfocado en la privacidad para modelos de Ollama, construido con React y TypeScript. Úsalo para experimentar rápidamente con distintos endpoints y modelos de Ollama en una interfaz limpia y responsiva.

![Captura en modo claro](misc/simple-ollama-chat-main-screenshot-light.png)
![Captura en modo oscuro](misc/simple-ollama-chat-main-screenshot-dark.png)

## Características

- Chatea con modelos de Ollama usando una interfaz limpia e intuitiva.
- Conéctate a cualquier endpoint de la API de Ollama.
- Cambia de modelo al instante.
- Activa el modo "pensamiento" para modelos que lo soporten.
- Respuestas en streaming para una experiencia más dinámica y en tiempo real.
- Soporte para tema claro y oscuro.
- Privacidad primero: el historial de chat se guarda localmente en el `localStorage` del navegador.
- Prompt interno por defecto en español (responde en español y no inventa datos cuando falta contexto), con preset base "Español preciso" y botones de configuración por defecto (precisos).
- Errores de conexión traducidos a español (502/403/fallos de red) con sugerencias accionables, y validación de la URL del servidor (http/https).

## Requisitos

- Node.js (recomendado mediante `nvm`) y `npm`.
- Una instancia de [Ollama](https://ollama.com/) en ejecución (local o remota).

## Inicio rápido

### Local (Node + Ollama en tu máquina)

Ejecuta estos comandos para comenzar en local:

```sh
# Clonar el repositorio
git clone https://github.com/jonigl/simple-ollama-chat.git
cd simple-ollama-chat

# Instalar dependencias
npm install

# Iniciar el servidor de desarrollo
npm run dev
```

Abre `http://localhost:8080` (o la URL que muestre Vite) en tu navegador.

### Docker Compose (web + Ollama)

Este repositorio incluye un `docker-compose.yml` que inicia tanto la interfaz web como Ollama.

```sh
docker compose up --build
```

Luego abre `http://localhost:8080`.

Notas:
- El contenedor web hace proxy de `/api/*` al servicio `ollama` mediante Nginx, por lo que la URL por defecto de Ollama (`http://localhost:11434`) también funciona cuando Ollama está expuesto en tu host.
- Descarga un modelo dentro del contenedor de Ollama (ejemplo): `docker compose exec ollama ollama pull qwen2.5:1.5b`

## Uso

- Ingresa la URL de tu servidor Ollama (por defecto: `http://localhost:11434`) y actualiza los modelos.
- Selecciona un modelo y comienza a chatear.
- Usa el panel de configuración para activar el streaming y cambiar el tema.
- Usa la barra lateral del historial para gestionar conversaciones (renombrar, fijar, eliminar).

## Privacidad y almacenamiento

Todo el historial de chat se guarda localmente en el `localStorage` del navegador por defecto. No se envían datos a ningún almacenamiento de terceros a menos que configures explícitamente un endpoint remoto.

## Puente MCP

Para integrar y probar servidores Model Context Protocol (MCP) con este cliente, puedes usar `ollama-mcp-bridge`: https://github.com/jonigl/ollama-mcp-bridge.

El puente actúa como un proxy delante de la API de Ollama, permitiendo que este cliente funcione con configuraciones habilitadas para MCP apuntando la URL del servidor Ollama al endpoint del puente.

## Stack tecnológico

- Vite
- React + TypeScript
- Tailwind CSS
- Componentes de shadcn/ui

Este proyecto fue generado inicialmente con Lovable.
