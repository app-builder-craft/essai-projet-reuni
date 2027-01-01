import { DOCUMENT, Location } from '@angular/common';
import { computed, inject, LOCALE_ID, Service, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import {
    getSpacing,
    setSpacing,
    type Spacing,
    getPreference,
    setPreference,
    type Preference,
} from '../theme/color-scheme';

// Moteur du cadre : ce qui se passe autour des pages, sans rien dessiner.
export interface FrameLanguage {
    readonly code: string;
    readonly label: string;
    readonly href: string;
    readonly current: boolean;
}

const LANGUAGES = ['fr'].map((code) => {
    const label =
        new Intl.DisplayNames(code, { type: 'language' }).of(code) ?? code;
    return {
        code,
        label: label.charAt(0).toLocaleUpperCase(code) + label.slice(1),
    };
});

@Service({ autoProvided: true })
export class ApplicationFrame {
    private readonly router = inject(Router);
    private readonly locale = inject(LOCALE_ID);
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects)
        ),
        { initialValue: this.router.url }
    );
    private readonly document = inject(DOCUMENT);
    private readonly address = signal(this.document.location.href);
    readonly title = $localize`:Nom visible du produit@@app.title:Studio des lucioles`;
    readonly scheme = computed(() => getPreference());
    readonly spacing = computed(() => getSpacing());
    readonly languages = computed<readonly FrameLanguage[]>(() =>
        LANGUAGES.map(({ code, label }) => ({
            code,
            label,
            href: '/' + code + this.url(),
            current: this.locale.toLowerCase() === code.toLowerCase(),
        }))
    );
    constructor() {
        inject(Location).onUrlChange(() =>
            this.address.set(this.document.location.href)
        );
    }
    // Adresse d'un élément de la page affichée. Un fragment seul partirait de
    // `<base>`, donc de l'accueil, et rechargerait l'application.
    anchor(id: string): string {
        return new URL('#' + id, this.address()).href;
    }
    setScheme(value: Preference): void {
        setPreference(value);
    }
    setSpacing(value: Spacing): void {
        setSpacing(value);
    }
}
