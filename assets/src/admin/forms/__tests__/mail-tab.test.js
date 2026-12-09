// WordPress packages that the build leaves to the browser are not installed here.
jest.mock( '@wordpress/a11y', () => ( { speak: jest.fn() } ), {
	virtual: true,
} );
jest.mock( '@wordpress/components', () => ( {} ), { virtual: true } );
jest.mock( '@wordpress/element', () => ( {} ), { virtual: true } );

import { routeSummary } from '../mail-tab';

const fields = [
	{
		id: 'f1',
		type: 'text',
		label: 'Topic',
		name: 'topic',
	},
];
const rule = { field: 'f1', op: 'is', value: 'Invoice' };
const route = ( to, rules = [ rule ] ) => ( {
	to,
	conditions: { mode: 'all', rules },
} );

describe( 'routeSummary', () => {
	it( 'names the first address and the rule', () => {
		expect( routeSummary( route( 'a@example.com' ), fields ) ).toBe(
			'a@example.com when “Topic” is “Invoice”'
		);
	} );

	it( 'counts further addresses, split at commas only', () => {
		expect(
			routeSummary( route( 'a@example.com, b@example.com' ), fields )
		).toContain( 'a@example.com and 1 more when' );
		expect(
			routeSummary( route( 'Max Mustermann <a@example.com>' ), fields )
		).toContain( 'Max Mustermann <a@example.com> when' );
	} );

	it( 'says so when address or rule is missing', () => {
		expect( routeSummary( route( '', [] ), fields ) ).toBe(
			'(no address) when (no rule)'
		);
	} );

	it( 'shortens very long addresses', () => {
		const summary = routeSummary( route( 'a'.repeat( 200 ) ), fields );
		expect( summary.startsWith( `${ 'a'.repeat( 80 ) }… when` ) ).toBe(
			true
		);
	} );
} );
