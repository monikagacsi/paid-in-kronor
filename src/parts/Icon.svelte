<script lang="ts">
  const SHAPES = {
    left: 'M12 4l-6 6 6 6',
    right: 'M8 4l6 6-6 6',
    down: 'M4 7l6 6 6-6',
    close: 'M4 4l12 12M16 4L4 16',
    out: 'M8 4H4v12h12v-4M11 4h5v5M16 4l-8 8',
    problem: 'M10 3l8 14H2zM10 8v4M10 14.5v.01',
  }
  let { shape }: { shape: keyof typeof SHAPES } = $props()
</script>

<svg class="icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d={SHAPES[shape]} /></svg>
