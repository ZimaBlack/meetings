# Google Calendar y correos · pasos

Unos 15 minutos. Todo queda en tu cuenta de Google y en tu Supabase; no hay que pagar nada.

## 1. Supabase
1. **SQL Editor → New query**, pegá todo `supabase/calendario.sql` y tocá **Run**.
2. En los resultados aparece **secreto para el script**: copialo (lo usás en el paso 2).

## 2. El script de Google
1. Entrá a **script.google.com → Nuevo proyecto** y llamalo `Reuniones ZMA BLK`.
2. Borrá lo que haya en `Código.gs` y pegá todo `google-apps-script/Codigo.gs`.
3. En `CONFIG.SECRETO`, reemplazá `PEGAR-ACA-EL-SECRETO` por el secreto. **Guardar**.
4. A la izquierda, **Servicios (+) → Google Calendar API → Agregar** (dejá el nombre `Calendar`).
5. Arriba elegí la función **configurar** y tocá **Ejecutar**. Google pide permisos:
   **Revisar permisos → tu cuenta**. Si dice "Google no verificó esta app", es porque el script es tuyo:
   **Configuración avanzada → Ir a Reuniones ZMA BLK → Permitir**.
   Al terminar, el registro dice "Listo: tus horarios ocupados se mandan cada 15 minutos".
6. **Implementar → Nueva implementación →** engranaje **→ Aplicación web**.
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
   
   **Implementar** y copiá la **URL de la aplicación web** (termina en `/exec`).

## 3. Unir las dos cosas
En Supabase, **SQL Editor**, pegá esto con tu URL y tocá **Run**:

```sql
update reunion.integracion set script_url = 'PEGAR-LA-URL-QUE-TERMINA-EN-/exec';
```

## 4. Probar
1. Reservá un horario en https://zimablack.github.io/meetings/ con un correo tuyo.
2. Tiene que aparecer el evento en tu calendario (con Meet), llegarte el aviso y la confirmación.
3. Cancelala en el portal: el evento se borra.
4. Poné un evento "Ocupado" en tu calendario: a los 15 minutos ese horario deja de ofrecerse.

## Copia a Zima Black (cuando tengas la dirección)
1. En el script, completá `CONFIG.COPIA_ZIMA` con la dirección y guardá.
2. **Implementar → Gestionar implementaciones →** lápiz **→ Versión: Nueva versión → Implementar**. La URL no cambia.

Desde ahí, el aviso de cada reserva llega también a Zima Black, y cuando el visitante responde la confirmación,
la respuesta va a vos y a Zima Black.

## Bueno saber
- Gmail deja mandar unos 100 correos por día desde un script: sobra para reuniones.
- El visitante recibe dos correos: la invitación de Google Calendar y la confirmación con tu firma.
- Si cambiás el código, siempre hay que hacer el paso "Nueva versión"; si no, sigue corriendo la anterior.
- Para desconectar todo: `update reunion.integracion set script_url = null;` y borrar el activador del script (ícono del reloj).
