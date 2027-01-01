import {
    ChangeDetectionStrategy,
    Component,
    effect,
    ElementRef,
    inject,
    signal,
    viewChild,
} from '@angular/core';
import { ApplicationFrame } from '@socle/studio';

function dismissDisplay(button: HTMLButtonElement, close: () => void) {
    const outside = (event: MouseEvent) => {
        if (
            event.target instanceof Node &&
            !button.parentElement?.contains(event.target)
        )
            close();
    };
    const escape = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
        button.focus();
    };
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
        document.removeEventListener('click', outside, true);
        document.removeEventListener('keydown', escape, true);
    };
}

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    selector: 'app-cadre',
    templateUrl: './cadre.component.html',
    styleUrl: './cadre.component.css',
})
export class CadreComponent {
    protected readonly frame = inject(ApplicationFrame);
    protected readonly displayOpen = signal(false);
    private readonly displayButton =
        viewChild.required<ElementRef<HTMLButtonElement>>('displayButton');

    constructor() {
        effect((cleanup) => {
            if (this.displayOpen())
                cleanup(
                    dismissDisplay(this.displayButton().nativeElement, () =>
                        this.displayOpen.set(false)
                    )
                );
        });
    }
}
