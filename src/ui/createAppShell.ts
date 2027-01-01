import { DEFAULT_CUBE_SIZE, DEFAULT_CUBE_SPACING, MAX_CUBE_COUNT } from '../config';

export interface AppShell {
  viewport: HTMLElement;
  backendLabel: HTMLElement;
  stateLabel: HTMLButtonElement;
  toggleButton: HTMLButtonElement;
  resetButton: HTMLButtonElement;
}

export interface AppShellOptions {
  readonly embedded?: boolean;
}

export function createAppShell(root: HTMLElement, options: AppShellOptions = {}): AppShell {
  root.innerHTML = `
    <div class="app-frame${options.embedded ? ' app-frame--embedded' : ''}">
      <header class="topbar">
        <a class="brand" href="#" aria-label="ForgeECS home">
          ${options.embedded ? '' : '<img class="brand-logo" src="./brand/logo.svg" alt="" />'}
          <span class="brand-name">Forge<span>ECS</span></span>
        </a>
        <div class="topbar-meta"><span class="eyebrow">WEBGPU · WEBGL2</span><span class="topbar-rule"></span><span class="meta-copy">CPU simulation / GPU render</span></div>
      </header>
      <main class="main-layout">
        <section class="intro">
          <div class="intro-copy">
            <div class="eyebrow accent"><span class="live-dot"></span> PERFORMANCE PLAYGROUND</div>
            <h1>Lots of <em>Cubes</em></h1>
            <p>A compact look at ForgeECS updating a field of objects on the CPU, then sending the transforms to a 3D renderer in one batch.</p>
          </div>
          <div class="intro-note"><span class="note-index">01 / 01</span><span>Drag to orbit<br />Scroll to zoom</span></div>
        </section>
        <section class="demo-grid" aria-label="3D cube demo">
          <div class="viewport-card">
            <div class="viewport-topline"><span><b class="status-pip"></b> LIVE SCENE</span><span id="backend-label">Starting renderer…</span></div>
            <div class="viewport" id="viewport" aria-label="Interactive 3D cube scene"></div>
            <div class="viewport-overlay"><span class="scene-tag">FORGE / 3D</span><span class="scene-count"><strong id="cube-count">1,000</strong><small>OBJECTS</small></span></div>
            <div class="viewport-footer"><span>DRAG TO ORBIT</span><span class="crosshair">＋</span><span>SCROLL TO ZOOM</span></div>
          </div>
          <aside class="control-panel">
            <div class="panel-heading"><div><span class="eyebrow">SCENE CONTROL</span><h2>Simulation</h2></div><span class="panel-number">A</span></div>
            <div class="control-block">
              <label class="control-label" for="shape-select">Object shape</label>
              <select id="shape-select" class="shape-select" aria-label="Object shape">
                <option value="cube">Cube</option>
                <option value="sphere">Sphere</option>
                <option value="knot">Torus knot</option>
              </select>
            </div>
            <div class="control-block">
              <div class="control-label"><span>Object count</span><span class="control-value" id="count-value">1,000</span></div>
              <div class="count-options"><button class="count-option active" data-count="1000" type="button">1,000</button><button class="count-option" data-count="10000" type="button">10,000</button><button class="count-option" data-count="100000" type="button">100,000</button><button class="count-option" data-count="${MAX_CUBE_COUNT}" type="button">500,000</button></div>
              <input class="range-input" id="count-input" type="range" min="1000" max="${MAX_CUBE_COUNT}" step="1000" value="1000" aria-label="Object count" />
              <div class="range-ends"><span>1,000</span><span>${MAX_CUBE_COUNT.toLocaleString('en-US')}</span></div>
            </div>
            <div class="control-block">
              <div class="control-label"><label for="spacing-input">Object spacing</label><span class="control-value" id="spacing-value">${DEFAULT_CUBE_SPACING.toFixed(2)}</span></div>
              <input class="range-input" id="spacing-input" type="range" min="0.5" max="4" step="0.05" value="${DEFAULT_CUBE_SPACING}" aria-label="Object spacing" />
              <div class="range-ends"><span>Close</span><span>Far apart</span></div>
            </div>
            <div class="control-block">
              <div class="control-label"><label for="size-input">Object size</label><span class="control-value" id="size-value">${DEFAULT_CUBE_SIZE.toFixed(2)}×</span></div>
              <input class="range-input" id="size-input" type="range" min="0.2" max="2" step="0.05" value="${DEFAULT_CUBE_SIZE}" aria-label="Object size" />
              <div class="range-ends"><span>Small</span><span>Large</span></div>
            </div>
            <div class="control-block speed-block">
              <div class="control-label"><label for="speed-input">Rotation speed</label><span class="control-value" id="speed-value">1.0×</span></div>
              <input class="range-input" id="speed-input" type="range" min="0" max="3" step="0.1" value="1" aria-label="Rotation speed" />
              <div class="range-ends"><span>Still</span><span>Fast</span></div>
            </div>
            <div class="button-row"><button class="button-primary" id="toggle-button" type="button" aria-pressed="false"><span class="button-icon">Ⅱ</span> Pause</button><button class="button-secondary" id="reset-button" type="button">Reset</button></div>
            <div class="divider"></div>
            <div class="panel-heading metrics-heading"><div><span class="eyebrow">THIS FRAME</span><h2>Timings</h2></div><span class="metric-live"><i></i> SAMPLE</span></div>
            <div class="metric-list">
              <div class="metric-row"><span>Frame rate</span><strong id="fps-value">— <small>FPS</small></strong></div>
              <div class="metric-row"><span>Simulation <small>CPU</small></span><strong id="ecs-value">— <small>ms</small></strong></div>
              <div class="metric-row"><span>Transform upload <small>CPU</small></span><strong id="upload-value">— <small>ms</small></strong></div>
              <div class="metric-row"><span>Render call <small>CPU</small></span><strong id="render-value">— <small>ms</small></strong></div>
            </div>
            <p class="panel-footnote">CPU timings use browser performance clocks. GPU execution time is not measured.</p>
          </aside>
        </section>
      </main>
      <footer class="site-footer"><span>FORGE<span class="footer-accent">ECS</span> / ENGINE EXAMPLE</span><span>ALL MOTION SIMULATED ON CPU</span></footer>
    </div>
  `;

  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Missing app shell element: ${selector}`);
    }

    return element;
  };

  return {
    viewport: query<HTMLElement>('#viewport'),
    backendLabel: query<HTMLElement>('#backend-label'),
    stateLabel: query<HTMLButtonElement>('#toggle-button'),
    toggleButton: query<HTMLButtonElement>('#toggle-button'),
    resetButton: query<HTMLButtonElement>('#reset-button'),
  };
}
