export { CadreComponent } from './cadre/cadre.component';
export const pages = {
    page_1111111111111111: () =>
        import('./pages/page_1111111111111111/page.component').then(
            (m) => m.PageComponent
        ),
};
