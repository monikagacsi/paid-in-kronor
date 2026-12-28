<header>
  <div class="row">
    <p class="name">Paid in Kronor</p>
    <p class="note">Stored on this device only</p>
  </div>
</header>

<main>
  <h1>Keep track of what every platform pays you, in SEK</h1>
  <p class="lead">You can’t add payouts yet. This page is the start of the build.</p>
</main>

<footer>
  <p>Stored on this device only. A free, independent tool, not connected to Skatteverket, Riksbanken or any platform.</p>
</footer>

<style>
  header {
    background: var(--orange);
  }

  .row,
  main,
  footer p {
    box-sizing: border-box;
    width: 100%;
    max-width: 1168px;
    margin: 0 auto;
    padding-inline: 24px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 28px;
    min-height: 60px;
  }

  .name {
    font: 700 22px/1.5 var(--heading);
  }

  .note,
  footer {
    font-size: 15px;
  }

  main {
    flex: 1;
    padding-block: 36px 48px;
  }

  .lead {
    margin-top: 16px;
    font-size: 18px;
  }

  footer {
    border-top: 1px solid var(--line);
    color: var(--quiet);
  }

  footer p {
    padding-block: 22px;
  }

  @media (max-width: 720px) {
    main {
      padding-top: 24px;
    }
  }
</style>
