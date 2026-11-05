<script lang="ts">
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
</script>

<Metadata title="关于" description="这里记录公开的文章、笔记、动态、作品、工具与资源。" path="/about" />
<main class="public-page about-page">
  <PageHeading
    title="关于这里，也关于正在成为的我。"
    eyebrow="A SMALL CORNER OF THE INTERNET"
    icon="about"
    intro="慢慢写，认真做，让每一次好奇都有回声。"
  />
  <div class="about-grid">
    <p class="about-lede">这里记录公开的文章、笔记、动态、作品、工具与资源。不是完整答案，只是一路走过时留下的坐标。</p>
    <div class="about-note">
      <span class="note-pin"><NavIcon name="notes" size={24} /></span>
      <p>慢慢写，认真做，<br />让每一次好奇都有回声。</p>
    </div>
  </div>
  <div class="about-facts">
    <div>
      <span>01</span><strong>记录</strong>
      <p>把想法写下来，才有机会重新理解它。</p>
    </div>
    <div>
      <span>02</span><strong>制作</strong>
      <p>从一个小问题出发，做出可以使用的东西。</p>
    </div>
    <div>
      <span>03</span><strong>收藏</strong>
      <p>保留喜欢的画面、文字和路上遇见的人。</p>
    </div>
  </div>
</main>

<style>
  .about-page {
    max-width: 1080px;
    margin: auto;
    min-width: 0;
  }
  .about-grid {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 14px;
    margin-bottom: 14px;
  }
  .about-lede {
    margin: 0;
    padding: 22px;
    border-radius: 16px;
    background: var(--content-card);
    font: 0.9375rem/1.9 var(--font-display);
  }
  .about-note {
    padding: 20px;
    border-radius: 16px;
    background: var(--content-card);
    color: var(--muted);
  }
  .note-pin {
    display: inline-grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
  }
  .about-note p {
    margin: 12px 0 0;
    font: 0.8rem/1.8 var(--font-display);
  }
  .about-facts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }
  .about-facts div {
    min-width: 0;
    padding: 18px 16px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .about-facts span {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    font: 0.78rem/1 var(--font-display);
  }
  .about-facts strong {
    display: block;
    margin: 12px 0 8px;
    font: 700 1.14rem/1.38 var(--font-display);
  }
  .about-facts p {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.65 var(--font-display);
  }
  @media (max-width: 760px) {
    .about-grid,
    .about-facts {
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .about-lede,
    .about-note {
      padding: 18px 16px;
    }
  }
</style>
