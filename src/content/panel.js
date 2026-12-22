/**
 * @fileoverview 画面下の操作パネルとダイアログ。
 * YouTubeのCSSと混ざらないように、Shadow DOMの中に作る。
 */
(() => {
  globalThis.ytms ??= {};

  const PANEL_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: Roboto, "Yu Gothic UI", sans-serif; }
    .panel {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
      z-index: 2147483000; display: flex; flex-direction: column;
      align-items: center; gap: 8px; width: max-content;
      max-width: calc(100vw - 32px); color: #f1f1f1; font-size: 14px;
    }
    .bar, .message {
      background: #212121; box-shadow: 0 4px 16px rgb(0 0 0 / 50%);
    }
    .bar {
      display: flex; align-items: center; gap: 8px;
      padding: 8px 8px 8px 20px; border-radius: 28px;
    }
    .count { font-weight: 600; white-space: nowrap; }
    .message {
      max-width: min(560px, 100%); max-height: 40vh; overflow-y: auto;
      padding: 12px 20px; border-radius: 12px; line-height: 1.6;
      white-space: pre-wrap; overflow-wrap: anywhere;
    }
    .message:empty { display: none; }
    button {
      flex: none; padding: 0 16px; height: 36px; border: 0; border-radius: 18px;
      background: #3f3f3f; color: #f1f1f1; font-size: 14px; cursor: pointer;
    }
    button:hover:enabled { background: #535353; }
    button:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }
    button:disabled { opacity: 0.4; cursor: default; }
    button.primary { background: #3ea6ff; color: #0f0f0f; }
    button.primary:hover:enabled { background: #65b8ff; }
    button.danger { background: #c62828; color: #fff; }
    button.danger:hover:enabled { background: #d84343; }
    button.close { width: 36px; padding: 0; background: transparent; }
    dialog {
      width: min(400px, calc(100vw - 32px)); max-height: 70vh; padding: 20px;
      border: 0; border-radius: 12px; background: #212121; color: #f1f1f1;
      font-size: 14px; line-height: 1.6;
    }
    dialog[open] { display: flex; flex-direction: column; gap: 16px; }
    dialog::backdrop { background: rgb(0 0 0 / 60%); }
    .heading { font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
    .list { display: flex; flex-direction: column; gap: 4px; overflow-y: auto; }
    .list button {
      width: 100%; height: auto; min-height: 40px; padding: 8px 12px;
      border-radius: 8px; background: transparent; text-align: left;
      overflow-wrap: anywhere;
    }
    .footer { display: flex; justify-content: flex-end; gap: 8px; }
  `;

  /**
   * @param {string} tag_name
   * @param {string=} class_name
   * @param {string=} text
   * @return {!HTMLElement}
   */
  function createElement(tag_name, class_name = '', text = '') {
    const element = document.createElement(tag_name);
    element.className = class_name;
    element.textContent = text;
    return element;
  }

  class Panel {
    /**
     * @param {!Array<!Object>} actions actions.jsの一覧。
     * @param {{onAction: function(!Object), onClear: function(),
     *     onClose: function()}} handlers
     */
    constructor(actions, {onAction, onClear, onClose}) {
      this.host = document.createElement('div');
      this.root = this.host.attachShadow({mode: 'closed'});
      // パネルでのキー操作が、YouTubeのショートカットとして扱われないようにする。
      this.host.addEventListener('keydown', (event) => event.stopPropagation());

      const bar = createElement('div', 'bar');
      this.count = createElement('span', 'count');
      this.message = createElement('div', 'message');
      this.message.setAttribute('role', 'status');
      this.clear_button = this.createButton('選択解除', '', onClear);
      this.action_buttons = actions.map((action) => ({
        action,
        button: this.createButton(
            action.label, action.style, () => onAction(action)),
      }));
      const close_button = this.createButton('✕', 'close', onClose);
      close_button.title = '複数選択を終了';
      close_button.setAttribute('aria-label', '複数選択を終了');

      bar.append(
          this.count, this.clear_button,
          ...this.action_buttons.map(({button}) => button), close_button);
      const container = createElement('div', 'panel');
      container.append(this.message, bar);
      this.root.append(createElement('style', '', PANEL_CSS), container);
      document.body.append(this.host);
    }

    /** @private */
    createButton(label, class_name, onClick) {
      const button = createElement('button', class_name, label);
      button.type = 'button';
      button.addEventListener('click', onClick);
      return button;
    }

    /**
     * @param {{count: number, context: ?Object, is_busy: boolean}} state
     */
    update({count, context, is_busy}) {
      this.count.textContent =
          context ? `${count}件を選択中` : 'この画面では選択できません';
      this.clear_button.hidden = !context;
      this.clear_button.disabled = is_busy || count === 0;
      for (const {action, button} of this.action_buttons) {
        button.hidden = !context || !action.isAvailable(context);
        button.disabled = is_busy || count === 0;
      }
    }

    /** @param {string} text 改行はそのまま表示する。空文字なら消す。 */
    showMessage(text) {
      this.message.textContent = text;
    }

    /**
     * 追加先のプレイリストを選んでもらう。
     * @param {string} heading
     * @param {!Array<{id: string, title: string}>} playlists
     * @return {!Promise<?{id: string, title: string}>} 取り消したらnull。
     */
    pickPlaylist(heading, playlists) {
      return this.openDialog(heading, (dialog, close) => {
        const list = createElement('div', 'list');
        for (const playlist of playlists) {
          list.append(
              this.createButton(playlist.title, '', () => close(playlist)));
        }
        const footer = createElement('div', 'footer');
        footer.append(this.createButton('キャンセル', '', () => close(null)));
        dialog.append(list, footer);
      });
    }

    /**
     * 元に戻せない操作の前に確認する。
     * @param {string} heading
     * @param {string} ok_label
     * @return {!Promise<boolean>}
     */
    async confirm(heading, ok_label) {
      const result = await this.openDialog(heading, (dialog, close) => {
        const footer = createElement('div', 'footer');
        footer.append(
            this.createButton('キャンセル', '', () => close(false)),
            this.createButton(ok_label, 'danger', () => close(true)));
        dialog.append(footer);
      });
      return result === true;
    }

    /**
     * @private
     * @param {string} heading
     * @param {function(!HTMLDialogElement, function(*))} build 中身を作る関数。
     * @return {!Promise<*>} Escで閉じたときはnull。
     */
    openDialog(heading, build) {
      return new Promise((resolve) => {
        const dialog = createElement('dialog');
        let result = null;
        dialog.append(createElement('div', 'heading', heading));
        build(dialog, (value) => {
          result = value;
          dialog.close();
        });
        dialog.addEventListener('close', () => {
          dialog.remove();
          resolve(result);
        });
        this.root.append(dialog);
        dialog.showModal();
      });
    }

    destroy() {
      this.host.remove();
    }
  }

  globalThis.ytms.Panel = Panel;
})();
