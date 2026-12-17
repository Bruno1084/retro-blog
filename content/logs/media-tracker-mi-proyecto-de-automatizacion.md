---
title: "MediaTracker: mi primer proyecto de automatización"
type: log
status: semilla
tags: [software]
created: 2026-11-12
updated: 2026-12-17
summary: Una lista de obras que he leído y visto, ahora automática, inteligente y funcionando 24/7.
---

Disfruto anotar cosas: hay cierta comodidad en ordenar, listar y categorizar elementos de forma que permitan dar sentido a un conjunto de datos separados.

## Listas y hábitos

Hace tres años que tengo un pequeño archivo de texto donde anoto los libros que leo en el año y su autor. Es simple y me funciona. A medida que pasó el tiempo, se fue llenando de registros.

A mediados de 2026 decidí pasar la lista a una planilla de Excel. A partir de eso tuve la idea de expandir los datos: anotar todos los libros que he leído, no solo los de ese año, y sumar columnas como fecha de inicio, fecha de finalización, género, etc. Luego se me dio por añadir películas, series y mangas. Tuve que modificar las tablas varias veces para agregar o quitar columnas que no me resultaban útiles, pasar los títulos de todas las obras a un solo idioma y normalizar los datos.

## Problema de accesibilidad

Una vez que terminé de agregar datos y modificar columnas, me encontré con otro problema: el archivo solo estaba disponible en mi computadora. Claro que podría subirlo a la nube y editarlo desde mi teléfono con una aplicación, pero la idea no me convencía. Cada vez que quería agregar alguna obra necesitaba tener la computadora a mano, lo cual no siempre era posible ni cómodo. ¿Esto no sería material para un proyecto? Pues sí.

Esta era la oportunidad perfecta para usar tecnologías que no conocía en un tipo de software que nunca había creado.

## n8n y automatización

Nunca había usado n8n; ni siquiera sabía que existía una herramienta de automatización sencilla que permitiera crear flujos mediante una interfaz gráfica. Antes de empezar a practicar, me dediqué a ver el primer curso de n8n que encontré en YouTube.

Después del curso y de una prueba, empecé el proyecto en sí. Lo primero fue listar los recursos que podía utilizar. Sabía que usar la API de WhatsApp no era viable: para conseguir los permisos necesitas una verificación de Meta que toma bastante tiempo. Me decanté por usar Google Cloud y su API de Gmail. Era la opción lógica: desde el primer momento necesitaba usar las APIs de Google Drive y Google Sheets.

Con las herramientas definidas, lo siguiente fue visualizar el flujo que debía seguir la automatización. En esta ocasión no me preocupaban la latencia ni el manejo de grandes cantidades de consultas: cuanto más simple, mejor.

Construí el flujo bloque a bloque: primero probaba qué debía hacer cada nodo, fijaba una respuesta esperada y lo conectaba al siguiente. En ese momento usaba el trigger y un correo simulado para iniciar el flujo.

Para interpretar el lenguaje natural usé un nodo simple de LLM conectado a la API de OpenAI, con un modelo pequeño: GPT-4o mini. Su trabajo es convertir el texto del correo en un JSON, siempre con el mismo formato. Después se decide si la consulta tiene como objetivo agregar, modificar o listar. Las hojas de Google Sheets se leen de punta a punta; no es lo más eficiente, pero funciona. Por último, al principio y al final del flujo están los nodos de correo con la API de Gmail. El flujo solo se activa al recibir un correo desde mi cuenta personal.

## AWS y Docker

El sistema funcionó como esperaba. Ahora el objetivo pasó a ser que operara todo el tiempo, no solo cuando mi PC estuviera ejecutándolo. Para eso usé Docker, que llevaba un tiempo posponiendo y que me pareció útil en esta ocasión. Con un contenedor simple funcionó. Luego creé una instancia de EC2 en AWS, instalé Docker y creé un contenedor con la imagen que ya había diseñado. Con esos pasos, la automatización funciona todo el día.

## El resultado final

El resultado es un flujo inteligente que responde las consultas que le envíes por correo electrónico. Agrega obras, modifica el estado de cualquiera de ellas y las lista por año, por estado o por autor.

Si quiero elegir rápido una película, mando un correo pidiendo la lista de mis películas pendientes. Cuando termino de verla, mando otro correo con la película y el nuevo estado, "terminado", y el agente lo actualiza en la planilla de Google Sheets. Es rápido y fácil de usar.

## Mejoras planeadas

El proyecto MediaTracker no termina acá, planeo seguir ampliando este flujo de automatización.

Algunas mejoras:

- Recordatorio de obras pendientes.
- Resumen trimestral.
- Responder con recomendaciones.
- Conectar una API para extraer datos de obras.
- Mejorar la eficiencia.

## Conclusión

Probar nuevas herramientas es importante como desarrollador. Aún más importante es probarlas en un entorno real: tal vez no se dé la oportunidad de usar ese conocimiento en tu trabajo en un futuro cercano, pero sin duda poner a prueba tu habilidad en un entorno real es fructífero. En el mundo real las cosas se rompen, no responden, los usuarios no cooperan y hay escenarios que no habías considerado. Adaptarse a esas situaciones es tu mayor recurso como desarrollador.
