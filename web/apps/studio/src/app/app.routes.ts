import { Routes } from '@angular/router';

export const appRoutes: Routes = [
    {
        path: '',
        data: { access: { mode: 'public', permissions: [] } },
        title: $localize`:Titre de la route@@page_1111111111111111.route-title:Studio des lucioles`,
        loadComponent: () =>
            import('@interface/studio').then((module) =>
                module.pages.page_1111111111111111()
            ),
    },
    { path: '**', redirectTo: '' },
];
