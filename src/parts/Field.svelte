<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'

  type Props = Omit<HTMLInputAttributes, 'value'> & { label: string; value: string | null; error?: string | undefined; hint?: string; unit?: string }
  let { label, value = $bindable(), error, hint, unit, ...rest }: Props = $props()

  const uid = $props.id()
</script>

<div class="field">
  <label for={uid}>{label}</label>
  <div class={{ unit }}>
  <input
    id={uid}
    type="text"
    autocomplete="off"
    {...rest}
    bind:value
    aria-invalid={error ? true : undefined}
    aria-describedby={error ? `${uid}-error` : hint ? `${uid}-hint` : undefined}
  />
  {#if unit}<span>{unit}</span>{/if}
  </div>
  {#if hint}<span id="{uid}-hint" class="quiet small">{hint}</span>{/if}
  {#if error}<span id="{uid}-error" class="error small">{error}</span>{/if}
</div>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .unit {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .unit input {
    width: 130px;
  }

  label {
    font-weight: 500;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 46px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }

  [aria-invalid] {
    border: 2px solid var(--ink);
    padding: 0 11px;
  }

  .error {
    font-weight: 600;
  }
</style>
