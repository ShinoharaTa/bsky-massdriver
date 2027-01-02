<script lang="ts">
  import { t } from "../lib/i18n";

  let { count, max }: { count: number; max: number } = $props();

  const RADIUS = 12;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  const remaining = $derived(max - count);
  const ratio = $derived(Math.min(count / max, 1));
  const state = $derived(remaining < 0 ? "over" : remaining <= 20 ? "near" : "ok");
  const label = $derived(
    remaining < 0 ? $t("compose.overLimit", { count: -remaining }) : $t("compose.remaining", { count: remaining })
  );
</script>

<div class="char-ring {state}" role="img" aria-label={label} title={label}>
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
    <circle cx="15" cy="15" r={RADIUS} class="track" />
    <circle
      cx="15"
      cy="15"
      r={RADIUS}
      class="value"
      stroke-dasharray={CIRCUMFERENCE}
      stroke-dashoffset={CIRCUMFERENCE * (1 - ratio)}
    />
  </svg>
  {#if state !== "ok"}
    <span class="num">{remaining}</span>
  {/if}
</div>

<style>
  .char-ring {
    display: flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
  }
  svg {
    transform: rotate(-90deg);
  }
  circle {
    fill: none;
    stroke-width: 3;
  }
  .track {
    stroke: var(--border);
  }
  .value {
    stroke: var(--primary);
    stroke-linecap: round;
    transition: stroke-dashoffset 0.15s;
  }
  .near .value { stroke: var(--warning); }
  .over .value { stroke: var(--danger); }
  .num {
    font-size: var(--font-xs);
    color: var(--warning);
    font-weight: 600;
    min-width: 2ch;
  }
  .over .num { color: var(--danger); }
</style>
