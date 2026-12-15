define(['dialoguetext', '../../shared/js/dialogueformat'], function (DialogueText, Format) {
    'use strict';

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function button(className, label, action, shortcut) {
        const node = element('button', className, label);
        node.type = 'button';
        node.onclick = action;
        if (shortcut) {
            const key = element('kbd', '', shortcut);
            key.setAttribute('aria-hidden', 'true');
            node.append(key);
        }
        return node;
    }

    class SequenceCaptions {
        constructor({name, cinematic, skippable, interactive, lineCount}, actions) {
            this.actions = actions;
            this.interactive = interactive && lineCount > 0;
            this.lineCount = lineCount;
            this.lines = [];
            this.panel = element('section', cinematic ? 'cutscene cinematic' : 'cutscene');
            this.panel.setAttribute('aria-label', 'Cutscene');
            this.cast = element('div', 'cutscene-cast');
            this.cast.setAttribute('aria-hidden', 'true');
            this.panel.append(this.cast);
            const header = element('div', 'cutscene-header');
            this.location = element('span', 'cutscene-location');
            header.append(element('strong', 'cutscene-title', name), this.location);
            if (skippable) {
                this.skip = button('cutscene-skip', 'Skip', actions.skip, 'Esc');
                this.skip.setAttribute('aria-label', 'Skip cutscene');
                this.skip.setAttribute('aria-keyshortcuts', 'Escape');
                header.append(this.skip);
            }
            this.message = element('div', 'cutscene-message');
            this.message.setAttribute('role', 'status');
            this.message.tabIndex = 0;
            this.message.setAttribute('aria-atomic', 'true');
            this.speaker = element('strong', 'cutscene-speaker');
            this.copy = element('span', 'cutscene-text');
            this.message.append(this.speaker, this.copy);
            this.panel.append(header, this.message);
            if (this.interactive) {
                this.controls = element('div', 'cutscene-controls');
                this.auto = button('cutscene-auto', 'Auto', () => this.setAuto(!this.automatic));
                this.auto.setAttribute('aria-pressed', 'false');
                this.auto.title = 'Advance lines automatically';
                this.back = button('cutscene-back', 'Back', () => this.previous());
                this.back.setAttribute('aria-keyshortcuts', 'ArrowLeft');
                this.count = element('span', 'cutscene-count');
                this.next = button('cutscene-next', '', () => this.advance(), 'Space');
                this.nextLabel = element('span', '');
                this.next.prepend(this.nextLabel);
                this.next.setAttribute('aria-keyshortcuts', 'Space Enter E ArrowRight');
                this.controls.append(this.auto, this.back, this.count, this.next);
                this.panel.append(this.controls);
            }
            if (this.controls) this.controls.hidden = true;
            this.clear();
            for (const type of ['click', 'touchstart', 'touchend', 'keydown', 'keyup']) {
                this.panel.addEventListener(type, event => event.stopPropagation());
            }
            this.key = event => this.handleKey(event);
            this.pause = () => {if (document.hidden && this.automatic) this.setAuto(false);};
            document.addEventListener('visibilitychange', this.pause);
            document.addEventListener('keydown', this.key, true);
            this.frame = element('div', 'cutscene-frame');
            this.frame.append(this.panel);
            document.getElementById('container').append(this.frame);
        }

        handleKey(event) {
            if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.target?.isContentEditable ||
                event.target?.closest?.('input, textarea, select, #chatbox, #global, #dialogue-popup')) return;
            const key = event.key;
            let action;
            if (key === 'Escape' && this.skip) action = this.actions.skip;
            else if (this.interactive) {
                if (key === 'ArrowLeft') action = () => this.previous();
                if ([' ', 'Enter', 'e', 'E', 'ArrowRight'].includes(key)) {
                    // Let focused buttons keep their regular keyboard activation.
                    if ((key === ' ' || key === 'Enter') && event.target?.tagName === 'BUTTON' && !event.repeat) return;
                    action = () => this.advance();
                }
            }
            if (!action) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) action();
        }

        show(line) {
            if (!this.interactive) this.lines.length = 0;
            this.lines.push(line);
            this.display(this.lines.length - 1);
        }

        display(index) {
            this.index = index;
            const line = this.lines[index];
            this.showCast(line.portraits);
            this.location.textContent = line.location || '';
            this.speaker.textContent = line.speaker || '';
            this.copy.replaceChildren();
            Format.append(this.copy, line.text);
            // Capture plain text before animated emphasis adds accessible copies of the glyphs.
            const characters = this.copy.textContent.length;
            if (!this.actions.reducedMotion()) DialogueText.presentInstant(this.copy);
            this.message.scrollTop = 0;
            this.message.hidden = false;
            if (!this.interactive) return;
            this.controls.hidden = false;
            this.back.hidden = this.count.hidden = this.lineCount === 1;
            this.back.disabled = index === 0;
            this.count.textContent = (index + 1) + ' / ' + this.lineCount;
            this.next.disabled = false;
            this.nextLabel.textContent = index + 1 === this.lineCount ? 'Done' : 'Next';
            this.readMs = Math.max(3500, line.seconds * 1000, 800 + characters * 65);
            this.deadline = Date.now() + this.readMs;
        }

        showCast(portraits = []) {
            this.cast.replaceChildren();
            for (const sprite of portraits) {
                const idle = sprite?.animationData?.idle_down || sprite?.animationData?.idle;
                if (!idle || !sprite.filepath) continue;
                const frame = element('span', 'cutscene-portrait');
                const sheet = element('img', '');
                sheet.alt = '';
                sheet.src = sprite.filepath;
                // One frame is the clipping window. Other rows may have more frames than idle.
                frame.style.aspectRatio = sprite.width + ' / ' + sprite.height;
                const columns = Math.max(...Object.values(sprite.animationData).map(animation => animation.length));
                sheet.style.width = columns * 100 + '%';
                sheet.style.top = -idle.row * 100 + '%';
                if (idle.length > 1 && !this.actions.reducedMotion()) {
                    sheet.className = 'cutscene-idle';
                    sheet.style.setProperty('--frames', idle.length);
                    sheet.style.animationDuration = idle.length * 240 + 'ms';
                }
                frame.append(sheet);
                this.cast.append(frame);
            }
        }

        setAuto(enabled) {
            this.automatic = enabled;
            this.auto.setAttribute('aria-pressed', String(enabled));
            this.deadline = Date.now() + this.readMs;
        }

        tick(time) {
            if (this.automatic && !this.next.disabled && time >= this.deadline && !document.hidden) this.advance();
        }

        previous() {
            if (this.back.disabled) return;
            this.setAuto(false);
            this.review(this.index - 1);
        }

        review(index) {
            this.actions.review(this.lines[index].shot);
            this.display(index);
            // Move focus off Back so Enter or Space continues from the reviewed line.
            if (document.activeElement === this.back) this.message.focus({preventScroll: true});
        }

        advance() {
            if (this.next.disabled) return;
            if (this.index < this.lines.length - 1) {
                this.review(this.index + 1);
                return;
            }
            // A non-skippable scene may still have time left on the current line.
            this.back.disabled = this.next.disabled = true;
            this.actions.advance(this.lines[this.index].index);
        }

        clear() {
            this.cast.replaceChildren();
            this.message.hidden = true;
            // Keep Skip out of the Next button's position during a pan or a slow round trip.
            if (this.controls) this.back.disabled = this.next.disabled = true;
            this.location.textContent = '';
        }

        skipping() {
            this.clear();
            this.skip.disabled = true;
            this.skip.textContent = 'Skipping…';
        }

        destroy() {
            document.removeEventListener('keydown', this.key, true);
            document.removeEventListener('visibilitychange', this.pause);
            this.frame.remove();
        }
    }

    return SequenceCaptions;
});
