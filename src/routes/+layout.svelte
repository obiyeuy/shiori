<script lang="ts">
  // Route groups own their chrome: (public) and /search render PublicLayout, while /workspace,
  // /login and the standalone games load without the public shell.
  let { children } = $props();
</script>

{@render children()}
