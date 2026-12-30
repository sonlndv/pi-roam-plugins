// Keep Paseo's bindings, stepping and draft semantics, but expose one named
// native range. A label handles pointers so a scroll never starts a drag.
import { RENDERERS } from 'paseo-plugin-genui/client/render';
import { useUiRuntime } from 'paseo-plugin-genui/client/runtime';
import { sliderValueAt, stepBy, stepRange } from 'paseo-plugin-genui/shared/logic/fieldLogic';
import { finiteNumber, isBinding, optionalText } from 'paseo-plugin-genui/shared/logic/values';
import { useRef } from 'react';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 });
const INTENT = 6; // Ignore finger jitter until the direction is known.

export function Slider({ props }) {
  const { theme: { colors }, setValue } = useUiRuntime();
  const gesture = useRef(null); // { id, x, y, before, dragging }
  const binding = props.value;
  if (!isBinding(binding)) return <RENDERERS.Slider props={props} />;

  const min = finiteNumber(props.min) ?? 0;
  const max = Math.max(min, finiteNumber(props.max) ?? 100);
  const step = Math.max(0.0001, finiteNumber(props.step) ?? 1);
  const current = Math.min(max, Math.max(min, finiteNumber(binding.value) ?? min));
  const position = `${max > min ? (current - min) / (max - min) * 100 : 0}%`;
  const label = optionalText(props.label);
  const name = label?.trim() || binding.name; // The name a Form sends.
  const set = value => setValue(binding.name, value);

  function valueAt({ clientX, currentTarget }) {
    const { left, right, width } = currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(currentTarget).direction === 'rtl';
    return sliderValueAt(rtl ? right - clientX : clientX - left, width, min, max, step);
  }
  function down(event) {
    if (event.button !== 0 || !event.isPrimary || gesture.current) return;
    // A finger or pen may be starting a scroll, so only a mouse acts at once.
    const dragging = event.pointerType === 'mouse';
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, before: binding.value, dragging };
    if (dragging) set(valueAt(event));
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event) {
    const active = gesture.current;
    if (active?.id !== event.pointerId) return;
    if (!active.dragging) {
      const dx = Math.abs(event.clientX - active.x);
      const dy = Math.abs(event.clientY - active.y);
      if (Math.max(dx, dy) < INTENT) return;
      if (dy >= dx) { gesture.current = null; return; }
      active.dragging = true;
    }
    set(valueAt(event));
  }
  function up(event) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    set(valueAt(event));
  }
  function cancel(event) {
    const active = gesture.current;
    if (active?.id !== event.pointerId) return;
    gesture.current = null;
    if (active.dragging) set(active.before);
  }

  const range = stepRange(min, max, step);
  // A native range rounds a bound value to its nearest step on render.
  // Keep off-grid values (including uneven upper bounds) exact instead.
  const steps = (current - min) / step;
  const aligned = Math.abs(steps - Math.round(steps)) < 1e-8;
  function keyDown(event) {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const page = Math.max(1, Math.round((max - min) / step / 10));
    const counts = {
      ArrowUp: 1, ArrowDown: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1,
      PageUp: page, PageDown: -page,
    };
    if (event.key === 'End') set(max);
    else if (Object.hasOwn(counts, event.key)) set(stepBy(current, counts[event.key], range));
    else return;
    event.preventDefault();
  }
  const ticks = [...new Set([0, .25, .5, .75, 1].map(t => sliderValueAt(t, 1, min, max, step)))];
  return (
    <section className="genui-slider" style={{ '--fill': colors.accent, '--muted': colors.foregroundMuted,
      '--track': colors.surface2, '--position': position }}>
      <div className="slider-heading"><span>{label}</span><strong>{number.format(current)}</strong></div>
      <div className="slider-controls">
        <button type="button" aria-label={`Decrease ${name}`} onClick={() => set(stepBy(current, -1, range))}>−</button>
        <label onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
          onLostPointerCapture={cancel}>
          <span className="slider-rail" />
          <input type="range" aria-label={name} min={min} max={max} step={aligned ? step : 'any'} value={current} onKeyDown={keyDown}
            onChange={event => set(event.currentTarget.valueAsNumber)} />
        </label>
        <button type="button" aria-label={`Increase ${name}`} onClick={() => set(stepBy(current, 1, range))}>+</button>
      </div>
      <div className="slider-ticks">
        {ticks.map(tick => <button type="button" key={tick} aria-label={`Set ${name} to ${number.format(tick)}`}
          onClick={() => set(tick)}>{number.format(tick)}</button>)}
      </div>
    </section>
  );
}
