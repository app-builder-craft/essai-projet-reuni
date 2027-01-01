import { DOCUMENT } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    inject,
    input,
} from '@angular/core';
import type { PageFailure } from './page-failure';

// Filet : cadre absent ou en erreur. La personne peut réessayer.
@Component({
    selector: 'app-frame-failure',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<main tabindex="-1">
        <div class="page-failure" role="alert">
            <h1 i18n="Page non chargée@@socle.page.failed">
                La page n’a pas pu être chargée.
            </h1>
            <button
                type="button"
                (click)="reload()"
                i18n="Bouton de rechargement@@socle.page.retry"
            >
                Réessayer
            </button>
        </div>
    </main>`,
})
export class FrameFailure {
    readonly failure = input.required<PageFailure>();
    private readonly document = inject(DOCUMENT);
    protected reload(): void {
        const url = this.failure().url();
        if (url === null) this.document.location.reload();
        else this.failure().reload(url);
    }
}
