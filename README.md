# GraphViewer

Extensión sencilla para Chrome (Manifest V3) que te permite visualizar e inspeccionar las consultas GraphQL de manera ordenada desde el **Side Panel** mientras navegas por cualquier aplicación web.

## Funcionalidades

- **Chrome Side Panel:** siempre disponible al hacer clic en el ícono de la extensión, sin necesidad de abrir DevTools ni mostrar banners de depuración.
- **Captura silenciosa (`fetch` y `XMLHttpRequest`):** inyectada en el `MAIN` world a nivel de `document_start`.
- **Detección automática:** reconoce peticiones GraphQL en cualquier endpoint (POST JSON, **batching** en arrays, GraphQL por **GET** y **Automatic Persisted Queries**).
- **Vista maestro-detalle:** lista limpia por pestaña activa con filtros rápidos (`Todas`, `Query`, `Mutation`, `Errores`) y búsqueda por nombre/consulta.
- **Inspección cómoda:**
  - **Query** con formateo automático y resaltado de sintaxis.
  - **Variables** y **Response** en un árbol JSON expandible/colapsable con búsqueda interna.
  - Indicadores claros para errores HTTP y `errors[]` de GraphQL.
  - Botones de copiar rápido: **Query**, **Variables**, **Response** y **cURL**.
- **Preserve log:** limpia el historial al recargar por defecto, con toggle para conservarlo.
- **Tema claro y oscuro:** automático según el sistema con cambio manual.

## Instalación en Chrome (modo desarrollador)

1. Instala las dependencias y compila la extensión:

```bash
npm install
npm run build
```

2. Abre Chrome y ve a `chrome://extensions`.
3. Activa el **Modo de desarrollador** (esquina superior derecha).
4. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta `dist/`.
5. Haz clic en el ícono de **GraphViewer** en la barra de Chrome para abrir el Side Panel y navega por tu aplicación web.

## Scripts útiles

- `npm run build`: verifica tipos con TypeScript y genera la carpeta `dist/` lista para Chrome.
- `npm test`: ejecuta las pruebas unitarias con Vitest.
