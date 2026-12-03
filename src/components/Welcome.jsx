import { useState } from 'preact/hooks';
import { setSettings, useSettings, joinHousehold } from '../lib/db.js';
import { COLORS } from './SettingsView.jsx';
import { cls } from '../lib/util.js';

export function Welcome({ invite, onDone }) {
  const s = useSettings();
  const [name, setName] = useState(s.me.name);
  const [color, setColor] = useState(invite ? COLORS[1] : COLORS[0]);
  return (
    <div class="welcome">
      <div class="welcome-art">
        <div class="logo-big">🧺</div>
      </div>
      <h1>Cesta</h1>
      <p class="lead">La lista de la compra de los dos. Con los precios de vuestros súpers, también sin cobertura.</p>
      {invite && <div class="invite-box">💌 Te han invitado a un hogar compartido. Al continuar veréis la misma lista.</div>}
      <form
        class="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setSettings({ me: { name: name.trim() || 'Yo', color }, onboarded: true });
          if (invite?.id) await joinHousehold(invite.id, invite.config);
          onDone();
        }}
      >
        <label class="field">
          <span>¿Cómo te llamas?</span>
          <input class="input big-input" value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="Tu nombre" autoFocus />
        </label>
        <div class="swatches">
          {COLORS.slice(0, 6).map((c) => (
            <button type="button" key={c} class={cls('swatch', color === c && 'on')} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
          ))}
        </div>
        <p class="muted small">Tu color identifica lo que añades a la lista.</p>
        <button class="btn primary full big">{invite ? 'Unirme' : 'Empezar'}</button>
      </form>
    </div>
  );
}
