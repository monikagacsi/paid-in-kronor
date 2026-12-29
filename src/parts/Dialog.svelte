<script lang="ts">
  import { onMount, type Snippet } from 'svelte'
  import Icon from './Icon.svelte'

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props()

  const uid = $props.id()
  let dialog: HTMLDialogElement

  onMount(() => {
    dialog.showModal()
    // Begin at the first field, not at the close button.
    dialog.querySelector<HTMLElement>('input, select')?.focus()
  })
</script>

<!-- Escape closes it too: the browser then sends the same close event. -->
<dialog bind:this={dialog} aria-labelledby="{uid}-title" {onclose}>
  <div class="top">
    <h2 id="{uid}-title">{title}</h2>
    <button type="button" aria-label="Close" onclick={() => dialog.close()}><Icon shape="close" /></button>
  </div>
  {@render children()}
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: 480px;
    max-width: 100vw;
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 0;
    border-radius: 6px;
    color: inherit;
    overflow-y: auto;
  }

  dialog::backdrop {
    background: rgb(35 26 14 / 55%);
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 8px 8px 20px;
    background: var(--orange);
  }

  .top button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .top button:focus-visible {
    outline-offset: -4px;
  }

  @media (max-width: 720px) {
    dialog {
      width: 100vw;
      height: 100dvh;
      max-height: 100dvh;
      border-radius: 0;
    }

    dialog[open] {
      display: flex;
      flex-direction: column;
    }
  }
</style>
