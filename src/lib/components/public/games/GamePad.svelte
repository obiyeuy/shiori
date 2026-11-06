<script lang="ts">
  import type { Direction } from '$lib/games/kit';
  let {
    onpress,
    label = '方向控制',
    disabled = false
  }: { onpress: (direction: Direction) => void; label?: string; disabled?: boolean } = $props();
  const controls: { direction: Direction; label: string; rotation: number }[] = [
    { direction: 'up', label: '上', rotation: 0 },
    { direction: 'left', label: '左', rotation: -90 },
    { direction: 'down', label: '下', rotation: 180 },
    { direction: 'right', label: '右', rotation: 90 }
  ];
</script>

<div class="gk-pad" role="group" aria-label={label}>
  {#each controls as control (control.direction)}
    <button
      type="button"
      class={control.direction}
      aria-label={`向${control.label}`}
      {disabled}
      onclick={() => onpress(control.direction)}
      ><svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        style={`transform:rotate(${control.rotation}deg)`}
        aria-hidden="true"><path d="m6 12 6-6 6 6M12 6v13" /></svg
      ></button
    >
  {/each}
</div>
