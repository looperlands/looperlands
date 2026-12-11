window.LooperTableChat = (() => {
    function create(send) {
        const node = document.createElement('aside');
        node.className = 'll-table-chat';
        node.hidden = true;
        node.setAttribute('aria-label', 'Table chat');
        node.innerHTML = `
            <section id="ll-table-chat-panel" hidden>
                <header><strong>Table chat</strong><small>Players at this table only</small></header>
                <div class="ll-table-log" role="log" aria-label="Table messages"></div>
                <form><input type="text" aria-label="Message the other players" placeholder="Message the table" maxlength="240" autocomplete="off">
                    <button type="submit">Send</button></form>
                <p class="ll-table-notice" role="status" hidden></p>
            </section>
            <div class="ll-table-alert" role="status" aria-atomic="true"></div>
            <button type="button" class="ll-table-toggle" aria-controls="ll-table-chat-panel" aria-expanded="false">
                Table chat<span class="ll-table-badge" aria-hidden="true" hidden></span>
            </button>`;
        document.body.append(node);
        const panel = node.querySelector('section'), log = node.querySelector('[role=log]'), input = node.querySelector('input');
        const toggle = node.querySelector('.ll-table-toggle'), notice = node.querySelector('.ll-table-notice');
        const badge = node.querySelector('.ll-table-badge'), alert = node.querySelector('.ll-table-alert');
        let scope = null, unread = 0, priorFocus, lastSent, alertTimer;

        function updateLabel() {
            badge.hidden = unread === 0;
            badge.textContent = unread > 99 ? '99+' : String(unread);
            toggle.classList.toggle('has-unread', unread > 0);
            toggle.setAttribute('aria-label', unread
                ? 'Table chat · ' + badge.textContent + ' unread message' + (unread === 1 ? '' : 's')
                : 'Table chat');
        }
        function clearAlert() {
            clearTimeout(alertTimer);
            alert.textContent = '';
        }
        function showAlert() {
            clearTimeout(alertTimer);
            alert.textContent = unread === 1 ? 'New table message' : badge.textContent + ' unread table messages';
            alertTimer = setTimeout(clearAlert, 4200);
        }
        function markRead() {
            unread = 0;
            updateLabel();
            clearAlert();
        }
        document.addEventListener('visibilitychange', () => {
            if (!panel.hidden && !document.hidden) markRead();
        });
        function setOpen(open) {
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
            if (open) {
                priorFocus = document.activeElement;
                markRead();
                log.scrollTop = log.scrollHeight;
                input.focus();
            } else if (node.contains(document.activeElement)) {
                if (node.hidden && priorFocus && !node.contains(priorFocus)) priorFocus.focus({preventScroll:true});
                else if (!node.hidden) toggle.focus({preventScroll:true});
            }
        }
        toggle.addEventListener('click', () => setOpen(panel.hidden));
        node.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !panel.hidden) {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
            }
        });
        node.querySelector('form').addEventListener('submit', event => {
            event.preventDefault();
            const value = input.value.trim();
            if (scope == null || !value) return;
            notice.hidden = true;
            lastSent = value;
            send(value, scope);
            input.value = '';
            input.focus();
        });

        function setScope(value) {
            value ??= null;
            if (value === scope) return;
            scope = value;
            node.hidden = value == null;
            setOpen(false);
            markRead();
            notice.hidden = true;
            log.replaceChildren();
            input.value = '';
            lastSent = '';
        }

        function receive(message) {
            if (scope == null) return;
            if (message.notice) {
                if (!input.value && lastSent) input.value = lastSent;
                notice.textContent = message.notice;
                notice.hidden = false;
                return;
            }
            if (typeof message.text !== 'string') return;
            const line = document.createElement('p');
            const author = document.createElement('strong');
            author.textContent = (message.mine ? 'You' : message.author || 'Looper') + ': ';
            line.append(author, document.createTextNode(message.text));
            log.append(line);
            if (log.children.length > 50) log.firstElementChild.remove();
            if (!panel.hidden) log.scrollTop = log.scrollHeight;
            if (!message.mine && (panel.hidden || document.hidden)) {
                unread = Math.min(100, unread + 1);
                updateLabel();
                if (panel.hidden && !document.hidden) showAlert();
            }
        }
        return {node, setScope, receive};
    }
    function bindChess(chat) {
        window.addEventListener('message', event => {
            if (window.parent === window || event.source !== window.parent || event.origin !== window.location.origin ||
                event.data?.channel !== 'looper-arcade-v1' || event.data.type !== 'chess' || !event.data.state) return;
            const state = event.data.state;
            if (state.chat) chat.receive(state.chat);
            else chat.setScope(state.chatScope);
        });
    }
    return {create, bindChess};
})();
