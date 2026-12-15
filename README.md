# Monitoreo Pro

Aplicación web para consultar las tasas de cambio oficial y paralelo en Venezuela y convertir montos entre dólares y bolívares.

## Instalar como aplicación

El sitio es una PWA: publícalo mediante HTTPS (por ejemplo, GitHub Pages) y ábrelo desde Chrome o un navegador compatible. Usa **Instalar aplicación** o **Añadir a pantalla de inicio** en el menú del navegador. La aplicación guarda la interfaz y las últimas tasas disponibles para poder abrirla sin conexión; para actualizar las cotizaciones se necesita internet.

Si Android sigue mostrando un icono anterior, elimina el acceso instalado y vuelve a instalar la aplicación desde el sitio actualizado. Algunos lanzadores conservan el icono anterior aunque la PWA ya se haya actualizado.

Para probarlo localmente, sirve esta carpeta con un servidor HTTP local. Los service workers no funcionan al abrir `index.html` directamente como archivo.

## Verificación

Con Node.js instalado, ejecuta las pruebas con:

```sh
node --test
```