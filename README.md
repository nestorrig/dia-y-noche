# Día—Noche

![Busto en dos tintas, de día](public/cover.png)

Una escena. El verbo es **pasar**.

El tiempo tiene una deriva constante hacia adelante. El scroll no ilustra el día y la noche: empuja esa misma velocidad. Hacia arriba el día se adelanta, hacia abajo se devuelve. No hay página; el ciclo no termina.

Si scrolleas, la velocidad del gesto gana. Si paras, la deriva retoma el paso. Si inviertes, la velocidad tiene que cruzar cero antes de que el sol dé la vuelta.

El dibujo es el de Cúspide: cubos en tinta, grano de risografía y borde por Sobel. De día la tinta es azul sobre papel. De noche el impreso se invierte.

## Desarrollo

```bash
npm install
npm run dev
```

Vite sirve el sitio en `http://localhost:5173/`.

- `npm run build` genera la versión de producción en `dist/`
- `npm run preview` sirve esa build

`#debug` abre el inspector.

## Stack

- [Vite](https://vite.dev/)
- [Three.js](https://threejs.org/) con WebGPURenderer y TSL
- [GSAP](https://gsap.com/) para la entrada de la interfaz

Hace falta un navegador con [WebGPU](https://caniuse.com/webgpu).

## Licencia

El código se distribuye bajo la [licencia MIT](./LICENSE).
