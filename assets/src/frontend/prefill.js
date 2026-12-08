/**
 * Fills fields from the address of the page: ?course=Basics fills the field "course", if the
 * form allows it for that field. Done here and not on the server, so a cached page never
 * carries the values of another visitor. The server checks every value again.
 */
import { prefillValue } from '../shared/values';

// Same limit as Validator::MAX_TEXT / MAX_TEXTAREA on the server.
const MAX_TEXT = 500;
const MAX_TEXTAREA = 10000;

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
	const value = first
		? prefillValue(
				type,
				raw,
				controls
					.map( ( control ) =>
						control.tagName === 'SELECT'
							? [ ...control.options ].map(
									( item ) => item.value
							  )
							: control.value
					)
					.flat()
		  )
		: null;
	if ( ! type || value === null ) {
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
