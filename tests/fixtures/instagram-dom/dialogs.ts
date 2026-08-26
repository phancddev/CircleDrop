/**
 * Fixture: an Instagram-style profile page where the dialog is the
 * default "modal list" rendering.
 */

export const PROFILE_PAGE_DOM = `
  <main>
    <header>
      <section>
        <h1>jane.doe</h1>
        <ul>
          <li>
            <a href="/followers/" aria-label="followers">
              <span>123 followers</span>
            </a>
          </li>
          <li>
            <a href="/following/" aria-label="following">
              <span>200 following</span>
            </a>
          </li>
        </ul>
      </section>
    </header>
  </main>
`;

export const FOLLOWERS_DIALOG_DOM = `
  <div role="dialog" aria-label="Followers">
    <div>
      <div>
        <div>
          <ul>
            <li><a href="/alpha.user/"><span>Alpha User</span></a></li>
            <li><a href="/beta.user/"><span>Beta User</span></a></li>
            <li><a href="/gamma.user/"><span>Gamma User</span></a></li>
          </ul>
        </div>
      </div>
    </div>
  </div>
`;

export const VIRTUALIZED_FOLLOWERS_DIALOG = `
  <div role="dialog" aria-label="Followers">
    <div class="virtual-list">
      <div style="height: 8000px;">
        <div style="transform: translateY(0px)">
          <a href="/virt.user.001/">User 1</a>
          <a href="/virt.user.002/">User 2</a>
          <a href="/virt.user.003/">User 3</a>
        </div>
      </div>
    </div>
  </div>
`;
