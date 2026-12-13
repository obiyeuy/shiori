<script lang="ts">
  import Metadata from '$lib/components/public/Metadata.svelte';
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import GameCover from '$lib/components/public/games/GameCover.svelte';
  import { gameCategories, gameNumber, games } from '$lib/games/catalog';

  const sections = gameCategories.map((category) => ({
    ...category,
    games: games.filter((game) => game.category === category.id)
  }));
</script>

<Metadata
  title="小游戏"
  description={`贪吃蛇、落块、扫雷、五子棋……${games.length} 款经典小游戏，打开即玩，记录只保存在你的浏览器里。`}
  path="/games"
/>
<main class="games-page">
  <PageHeading
    title="小游戏"
    eyebrow="A LITTLE PLAYROOM"
    icon="play"
    intro={`${games.length} 款经典小游戏，挑一个喜欢的，给自己几分钟轻松时间。`}
  />
  <nav class="jump" aria-label="游戏分类">
    {#each sections as section (section.id)}
      <a href={`#games-${section.id}`}>{section.label}<span>{section.games.length}</span></a>
    {/each}
  </nav>
  {#each sections as section (section.id)}
    <section class="game-section" id={`games-${section.id}`} aria-labelledby={`games-${section.id}-title`}>
      <header class="section-head">
        <span>{section.english}</span>
        <h2 id={`games-${section.id}-title`}>{section.label}</h2>
        <p>{section.intro}</p>
      </header>
      <ul class="game-directory" aria-label={`${section.label}入口`}>
        {#each section.games as game (game.slug)}
          <li>
            <a class="game-card" href={`/games/${game.slug}`} aria-label={`进入 ${game.title}`}>
              <div class="game-copy">
                <span class="game-kicker">{gameNumber(game.slug)} / {game.kind}</span>
                <h3>{game.title} <span aria-hidden="true">↗</span></h3>
                <p>{game.blurb}</p>
                <span class="game-meta">{game.controls} <i>·</i> {game.note}</span>
              </div>
              <div class="game-cover"><GameCover slug={game.slug} /></div>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</main>

<style>
  .games-page {
    width: 100%;
    max-width: 1080px;
    margin: auto;
    min-width: 0;
    font-family: var(--font-display);
  }
  .jump {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 18px 0 6px;
  }
  .jump a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 6px 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--content-card);
    color: var(--text);
    font: 0.74rem/1.4 var(--font-display);
    text-decoration: none;
  }
  .jump a:hover {
    border-color: var(--focus);
    color: var(--focus);
  }
  .jump span {
    color: var(--muted);
    font: 0.62rem/1 var(--font-accent);
  }
  .game-section {
    scroll-margin-top: 90px;
    margin-top: 30px;
  }
  .section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
  }
  .section-head > span {
    width: 100%;
    color: var(--focus);
    font: 0.56rem/1.5 var(--font-mono);
    letter-spacing: 0.16em;
  }
  .section-head h2 {
    margin: 0;
    font: 600 1.08rem/1.4 var(--font-display);
  }
  .section-head p {
    margin: 0;
    color: var(--muted);
    font: 0.74rem/1.6 var(--font-display);
  }
  .game-directory {
    list-style: none;
    padding: 0;
    margin: 12px 0 0;
    display: grid;
    gap: 0;
  }
  .game-directory li {
    min-width: 0;
    border-top: 1px solid var(--line);
  }
  .game-directory li:last-child {
    border-bottom: 1px solid var(--line);
  }
  .game-card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 160px;
    align-items: center;
    gap: 24px;
    min-height: 166px;
    padding: 22px 0;
    color: var(--text);
    text-decoration: none;
  }
  .game-card:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
    border-radius: 10px;
  }
  .game-copy {
    min-width: 0;
  }
  .game-kicker {
    color: var(--focus);
    font: 0.65rem/1.5 var(--font-display);
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 8px 0;
    font: 600 1.5rem/1.3 var(--font-display);
  }
  h3 > span {
    color: var(--muted);
    font: 400 1rem/1 var(--font-accent);
    transition: transform 0.2s;
  }
  .game-card:hover h3 {
    color: var(--focus);
  }
  .game-card:hover h3 > span {
    transform: translate(2px, -2px);
  }
  .game-copy p {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.7 var(--font-display);
  }
  .game-meta {
    display: block;
    margin-top: 10px;
    color: var(--muted);
    font: 0.64rem/1.6 var(--font-display);
  }
  .game-meta i {
    padding-inline: 7px;
    font-style: normal;
  }
  .game-cover {
    position: relative;
    height: 112px;
    overflow: hidden;
    border-radius: 10px;
  }
  @media (max-width: 620px) {
    .game-card {
      grid-template-columns: minmax(0, 1fr) 106px;
      gap: 14px;
      padding: 19px 0;
      min-height: 158px;
    }
    .game-cover {
      height: 106px;
    }
    .game-copy p {
      font-size: 0.73rem;
    }
    .game-kicker {
      font-size: 0.6rem;
    }
    h3 {
      font-size: 1.3rem;
      margin: 7px 0;
    }
    .game-meta {
      font-size: 0.58rem;
      margin-top: 8px;
    }
    .game-meta i {
      padding-inline: 3px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    h3 > span {
      transition: none;
    }
    .game-card:hover h3 > span {
      transform: none;
    }
  }
</style>
