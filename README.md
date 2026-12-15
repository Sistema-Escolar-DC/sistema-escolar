# Sistema escolar

Proyecto virtual de Administración de Empresas: sistema digital de gestión administrativa y contable para una escuela (caja, ingresos y egresos, inventario de bienes, reportes contables y formatos administrativos).

**Estado: fase 1 (cimientos).** Funcionan: acceso por usuario y rol (Director, Contador, Tesorero, Digitador, Consulta), bitácora, trabajo sin conexión con cola y sincronización, esquema de datos con montos en centavos, respaldos y despliegue automático. Los módulos de negocio llegan por fases (ver `arquitectura-sistema-escolar.md` del proyecto). Hoy incluye tres catálogos de ejemplo del motor: proveedores, rubros y períodos contables.

**Módulo de personal docente** (permisos, llegadas tardías, expedientes, carga académica, horarios, aulas, suplencias, comisiones, calendario, entregas, avisos, estadísticas, calculadoras y reportes en PDF y Excel): guía de uso en [`docs/manual-personal.md`](docs/manual-personal.md).

- Instalar y publicar (en español, sin programar): [`docs/guia-instalacion.md`](docs/guia-instalacion.md)
- Adaptarlo a cualquier escuela (identidad, niveles, turnos, dinero, roles, módulos, documentos, respaldos): [`docs/configuracion-escuela.md`](docs/configuracion-escuela.md)
- Despliegue automático del servidor a Apps Script (una sola vez): [`docs/guia-despliegue-automatico.md`](docs/guia-despliegue-automatico.md)
- Cómo está construido: [`docs/arquitectura.md`](docs/arquitectura.md)

## Para desarrollar

Requiere Node 20 o superior. Sin dependencias.

```
npm test          # construye y ejecuta las pruebas (servidor simulado en memoria incluido)
npm run build     # genera sitio/ (web) y dist/apps-script/ (servidor para pegar en Apps Script)
npm run dev -- --demo   # web + Google simulado en http://localhost:8787 (usuario director / Demo12345)
```

Después de cambiar algo en `fuente/`, ejecute `npm run build` y suba también `dist/`; el CI verifica que esté al día. Si el cambio es visible para el personal, anótelo en `fuente/web/novedades.json` y suba `version` en `package.json` (alimenta el botón «Novedades»; las pruebas lo exigen).

## Seguridad

El repositorio es público: no contiene claves ni datos. Las claves viven en las propiedades del script de Google; las contraseñas nunca se guardan en claro. El build falla si detecta secretos.
