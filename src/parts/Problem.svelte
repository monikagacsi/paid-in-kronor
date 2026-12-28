<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'

  // Something went wrong. Read out at once by screen readers.
  let { title, children }: { title: string; children?: Snippet } = $props()
</script>

<div class="problem" role="alert">
  <Icon shape="problem" />
  <p><strong>{title}</strong>{#if children}<br />{@render children()}{/if}</p>
</div>

<style>
  .problem {
    display: flex;
    gap: 12px;
    padding: 14px 16px;
    background: var(--area);
    text-align: left;
    overflow-wrap: anywhere;
  }
</style>
