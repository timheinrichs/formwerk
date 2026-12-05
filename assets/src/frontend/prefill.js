/**
 * Fills fields from the address of the page: ?course=Basics fills the field "course", if the
 * form allows it for that field. Done here and not on the server, so a cached page never
 * carries the values of another visitor. The server checks every value again.
 */
import { cleanAnswer } from '../shared/conditions';

// Same limit as Validator::MAX_TEXT / MAX_TEXTAREA on the server.
const MAX_TEXT = 500;
const MAX_TEXTAREA = 10000;

// Values a field of these types accepts; others keep what they have. The same checks as the
// Validator on the server, as far as they matter before anything is typed.
const ACCEPTS = {
	date: ( value ) => {
		const part = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec( value );
		if ( ! part ) {
			return false;
		}
		const date = new Date(
			Date.UTC( +part[ 1 ], part[ 2 ] - 1, +part[ 3 ] )
		);
		return (
			date.getUTCDate() === +part[ 3 ] &&
			date.getUTCMonth() === part[ 2 ] - 1
		);
	},
	time: ( value ) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test( value ),
	number: ( value ) => /^-?[0-9]+([.,][0-9]+)?$/.test( value ),
	email: ( value ) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test( value ),
};

/**
 * Type of a field, from its class formwerk-field--<type>.
 *
 * @param {HTMLElement} field Field wrapper.
 * @return {string} Field type.
 */
function typeOf( field ) {
	const match =
		/(?:^|\s)formwerk-field--(text|email|tel|url|number|date|time|textarea|select|radio|hidden)(?:\s|$)/.exec(
			field.className
		);
	return match ? match[ 1 ] : '';
}

/**
 * Sets the value of one field, if the field accepts it; otherwise the field keeps its value.
 *
 * @param {HTMLElement} field Field wrapper.
 * @param {string}      raw   Value from the address.
 */
function fill( field, raw ) {
	const type = typeOf( field );
	const controls = [ ...field.querySelectorAll( 'input, select, textarea' ) ];
	const first = controls[ 0 ];
	const value =
		type === 'textarea'
			? raw.trim()
			: cleanAnswer(
					type,
					raw.replace( /[\u0000-\u001F\u007F]+/g, ' ' ).trim()
			  );
	if ( ! first || ! type || value === '' ) {
		return;
	}
	if ( ACCEPTS[ type ] && ! ACCEPTS[ type ]( value ) ) {
		return;
	}
	if ( type === 'radio' ) {
		const option = controls.find( ( control ) => control.value === value );
		if ( option ) {
			option.checked = true;
		}
		return;
	}
	if ( type === 'select' ) {
		if ( [ ...first.options ].some( ( item ) => item.value === value ) ) {
			first.value = value;
		}
		return;
	}
	const limit = type === 'textarea' ? MAX_TEXTAREA : MAX_TEXT;
	const before = first.value;
	first.value = value.slice( 0, limit );
	// A browser that still finds the value unfit empties the field; the old value comes back.
	if ( first.value === '' ) {
		first.value = before;
	}
}

/**
 * Fills the fields of a form that may be filled from the address.
 *
 * @param {HTMLFormElement} form Form.
 */
export function setupPrefill( form ) {
	// After an attempt without JavaScript the form shows what was entered; that stays.
	if ( form.hasAttribute( 'data-formwerk-restored' ) ) {
		return;
	}
	const params = new URLSearchParams( window.location.search );
	form.querySelectorAll( '[data-formwerk-prefill]' ).forEach( ( field ) => {
		const name = field.dataset.formwerkName;
		if ( name && params.has( name ) ) {
			fill( field, params.get( name ) );
		}
	} );
}
