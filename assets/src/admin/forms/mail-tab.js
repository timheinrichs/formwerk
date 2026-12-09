import { speak } from '@wordpress/a11y';
import { Button, TextControl, TextareaControl } from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import ConditionsEditor, {
	conditionProblem,
	routeRule,
	routeSources,
	summarize,
} from './conditions-editor';

import {
	PlaceholderBar,
	controlProps,
	errorState,
	helpOrError,
	useTemplateTarget,
} from './template';

const SUBJECT_ID = 'formwerk-mail-subject';
const BODY_ID = 'formwerk-mail-body';

// As on the server (Routing::MAX_ROUTES).
export const MAX_ROUTES = 20;

// Null for administrators, who may use any address.
const allowed = window.formwerkAdmin?.allowedRecipients || null;

const addressHelp = () =>
	allowed
		? sprintf(
				/* translators: %s: list of allowed addresses and domains. */
				__(
					'One or more email addresses, separated by commas. Allowed by your administrator: %s',
					'formwerk'
				),
				allowed.join( ', ' )
		  )
		: __( 'One or more email addresses, separated by commas.', 'formwerk' );

const focusLater = ( id ) =>
	window.setTimeout( () => {
		const element = document.getElementById( id );
		( element?.matches( 'input, select, textarea, button' )
			? element
			: element?.querySelector( 'input, select, textarea, button' )
		)?.focus();
	}, 80 );

const SUMMARY_PART_MAX = 80;

const shorten = ( text ) =>
	text.length > SUMMARY_PART_MAX
		? `${ text.slice( 0, SUMMARY_PART_MAX ) }…`
		: text;

/**
 * A routing in a few words, for its collapsed form: accounts@example.com when “Topic” is “Invoice”.
 * Addresses are split at commas only, like on the server.
 *
 * @param {Object}   route  Routing: { to, conditions }.
 * @param {Object[]} fields All fields.
 * @return {string} Summary.
 */
export function routeSummary( route, fields ) {
	const [ first, ...others ] = route.to
		.split( ',' )
		.map( ( address ) => address.trim() )
		.filter( Boolean );
	let to = first ? shorten( first ) : __( '(no address)', 'formwerk' );
	if ( others.length ) {
		to = sprintf(
			/* translators: 1: first email address, 2: number of further addresses. */
			__( '%1$s and %2$d more', 'formwerk' ),
			shorten( first ),
			others.length
		);
	}
	return sprintf(
		/* translators: 1: email addresses, like accounts@example.com; 2: rules, like “Topic” is “Invoice”. */
		__( '%1$s when %2$s', 'formwerk' ),
		to,
		shorten( summarize( route.conditions, fields ) ) ||
			__( '(no rule)', 'formwerk' )
	);
}

/**
 * Routings: further recipients that depend on the answers. Every routing whose rules apply
 * gets the email; “Send to” gets it only when none applies.
 *
 * @param {Object}   props          Props.
 * @param {Object[]} props.routes   Routings: { to, conditions }.
 * @param {Object[]} props.fields   All fields.
 * @param {Object[]} props.errors   Errors from saving with path 'mail.routes'; most carry the index in `route`.
 * @param {Function} props.onChange Receives the new list.
 */
function Routes( { routes, fields, errors, onChange } ) {
	const sources = routeSources( fields );
	const isAddressError = ( error ) =>
		error.code.startsWith( 'route_to' ) ||
		error.code === 'mail_to_not_allowed';
	// A routing can have one problem with its addresses and one with its rules.
	const errorOf = ( index, addresses ) =>
		errors.find(
			( error ) =>
				error.route === index && isAddressError( error ) === addresses
		)?.message || '';
	const general = errors.find(
		( error ) => error.route === undefined || error.route === null
	)?.message;
	const hasErrorAt = ( index ) =>
		!! (
			errorOf( index, true ) ||
			errorOf( index, false ) ||
			conditionProblem( routes[ index ], sources, fields, true )
		);
	// Opened by hand. A routing with an error is open regardless and stays open after the
	// error is gone, so it does not close under the person's fingers while typing.
	const [ open, setOpen ] = useState( () => new Set() );
	const isOpenAt = ( index ) => open.has( index ) || hasErrorAt( index );
	const failingKey = routes
		.flatMap( ( _, index ) => ( hasErrorAt( index ) ? [ index ] : [] ) )
		.join();
	useEffect( () => {
		const opened = failingKey
			.split( ',' )
			.filter( Boolean )
			.map( Number )
			.filter( ( index ) => ! open.has( index ) );
		if ( ! opened.length ) {
			return;
		}
		setOpen( new Set( [ ...open, ...opened ] ) );
		speak(
			opened
				.map( ( index ) =>
					sprintf(
						/* translators: %d: number of the routing. */
						__(
							'Routing %d has an error and was opened.',
							'formwerk'
						),
						index + 1
					)
				)
				.join( ' ' )
		);
	}, [ failingKey, open ] );
	const toggle = ( index ) =>
		setOpen( ( current ) => {
			const next = new Set( current );
			if ( ! next.delete( index ) ) {
				next.add( index );
			}
			return next;
		} );
	const full = routes.length >= MAX_ROUTES;
	const addHints = [
		! sources.length && 'formwerk-mail-route-no-sources',
		full && 'formwerk-mail-route-full',
	].filter( Boolean );

	const setRoute = ( index, route ) =>
		onChange(
			routes.map( ( item, position ) =>
				position === index ? route : item
			)
		);

	const addRoute = () => {
		onChange( [
			...routes,
			{
				to: '',
				conditions: { mode: 'all', rules: [ routeRule( sources ) ] },
			},
		] );
		setOpen( ( current ) => new Set( [ ...current, routes.length ] ) );
		focusLater( `formwerk-mail-route-${ routes.length }-to` );
	};

	const removeRoute = ( index ) => {
		const next = routes.filter( ( _, position ) => position !== index );
		onChange( next );
		// Those behind the removed one move up.
		setOpen(
			( current ) =>
				new Set(
					[ ...current ]
						.filter( ( position ) => position !== index )
						.map( ( position ) =>
							position > index ? position - 1 : position
						)
				)
		);
		speak(
			sprintf(
				/* translators: %d: number of the routing. */
				__( 'Routing %d removed.', 'formwerk' ),
				index + 1
			)
		);
		// Focus goes to the routing now at this place: its field, or its toggle when collapsed.
		// `open` and the errors still describe the list before removal, so the routing that
		// moved up from `target + 1` is looked up at its old position.
		const target = Math.min( index, next.length - 1 );
		focusLater(
			next.length
				? `formwerk-mail-route-${ target }-${
						isOpenAt( target >= index ? target + 1 : target )
							? 'to'
							: 'toggle'
				  }`
				: 'formwerk-mail-route-add'
		);
	};

	return (
		<section
			className="formwerk-routes"
			aria-labelledby="formwerk-routes-heading"
		>
			<h3 id="formwerk-routes-heading" className="formwerk-routes__title">
				{ __( 'Routing by answers', 'formwerk' ) }
			</h3>
			<p className="formwerk-hint">
				{ routes.length
					? __(
							'Every routing whose rules apply gets the email. The addresses under “Send to” get it only when none applies.',
							'formwerk'
					  )
					: __(
							'Send the notification to other addresses depending on the answers. For example to accounts@example.com when “Topic” is “Invoice”. When no routing applies, the email goes to “Send to”.',
							'formwerk'
					  ) }
			</p>
			{ general && (
				<p
					className="formwerk-field-error"
					id="formwerk-mail-routes-error"
				>
					<span>
						{ __( 'Error:', 'formwerk' ) } { general }
					</span>
				</p>
			) }
			{ routes.map( ( route, index ) => {
				const addressError = errorOf( index, true );
				const conditionError = errorOf( index, false );
				const id = `formwerk-mail-route-${ index }`;
				const hasError = hasErrorAt( index );
				const isOpen = isOpenAt( index );
				return (
					<fieldset
						key={ index }
						className={ `formwerk-route${
							hasError ? ' has-error' : ''
						}${ isOpen ? '' : ' is-collapsed' }` }
					>
						<legend className="formwerk-route__legend">
							{ sprintf(
								/* translators: %d: number of the routing. */
								__( 'Routing %d', 'formwerk' ),
								index + 1
							) }
						</legend>
						<div className="formwerk-route__head">
							<Button
								id={ `${ id }-toggle` }
								className="formwerk-route__toggle"
								variant="tertiary"
								icon={
									isOpen ? 'arrow-up-alt2' : 'arrow-down-alt2'
								}
								iconPosition="right"
								aria-expanded={ isOpen }
								aria-controls={
									isOpen ? `${ id }-panel` : undefined
								}
								// An error keeps the routing open until it is fixed.
								onClick={ () => ! hasError && toggle( index ) }
								__next40pxDefaultSize
							>
								{ hasError
									? `${ __(
											'Error:',
											'formwerk'
									  ) } ${ routeSummary( route, fields ) }`
									: routeSummary( route, fields ) }
							</Button>
							<Button
								className="formwerk-route__remove"
								variant="link"
								isDestructive
								onClick={ () => removeRoute( index ) }
							>
								{ sprintf(
									/* translators: %d: number of the routing. */
									__( 'Remove routing %d', 'formwerk' ),
									index + 1
								) }
							</Button>
						</div>
						{ isOpen && (
							<div
								className="formwerk-route__panel"
								id={ `${ id }-panel` }
							>
								<TextControl
									{ ...controlProps }
									{ ...errorState( addressError ) }
									id={ `${ id }-to` }
									label={ __(
										'Email addresses',
										'formwerk'
									) }
									value={ route.to }
									onChange={ ( to ) =>
										setRoute( index, { ...route, to } )
									}
									type="text"
									inputMode="email"
									autoComplete="off"
									spellCheck={ false }
									help={ helpOrError(
										addressError,
										addressHelp()
									) }
								/>
								<ConditionsEditor
									id={ `${ id }-condition` }
									condition={ route.conditions }
									sources={ sources }
									fields={ fields }
									forRoute
									error={ conditionError }
									onChange={ ( conditions ) =>
										setRoute( index, {
											...route,
											conditions,
										} )
									}
								/>
							</div>
						) }
					</fieldset>
				);
			} ) }
			<Button
				id="formwerk-mail-route-add"
				variant="secondary"
				icon="plus"
				onClick={ addRoute }
				disabled={ full || ! sources.length }
				accessibleWhenDisabled
				aria-describedby={ addHints.join( ' ' ) || undefined }
				__next40pxDefaultSize
			>
				{ __( 'Add routing', 'formwerk' ) }
			</Button>
			{ ! sources.length && (
				<p
					className="formwerk-hint"
					id="formwerk-mail-route-no-sources"
				>
					{ __(
						'Add a field that visitors fill in first; the rules look at its answer.',
						'formwerk'
					) }
				</p>
			) }
			{ full && (
				<p className="formwerk-hint" id="formwerk-mail-route-full">
					{ sprintf(
						/* translators: %d: highest number of routings. */
						__(
							'A form can have at most %d routings. Combine their rules, or remove one.',
							'formwerk'
						),
						MAX_ROUTES
					) }
				</p>
			) }
		</section>
	);
}

export default function MailTab( {
	form,
	errors,
	routeErrors = [],
	onChange,
} ) {
	const mail = form.mail;
	const routes = mail.routes || [];
	const setKey = ( key, value ) =>
		onChange( { ...form, mail: { ...mail, [ key ]: value } } );
	const set = ( key ) => ( value ) => setKey( key, value );
	const { insert, focusSubject, focusBody } = useTemplateTarget( {
		subjectId: SUBJECT_ID,
		bodyId: BODY_ID,
		values: mail,
		onChange: setKey,
	} );

	return (
		<div className="formwerk-fields formwerk-mail">
			<p className="formwerk-intro">
				{ __(
					'Every submission is saved under “Submissions” and also sent to you by email. If the visitor entered an email address, a reply to that email goes straight to them.',
					'formwerk'
				) }
			</p>
			<TextControl
				{ ...controlProps }
				{ ...errorState( errors[ 'mail.to' ] ) }
				id="formwerk-mail-to"
				label={ __( 'Send to', 'formwerk' ) }
				value={ mail.to }
				onChange={ set( 'to' ) }
				type="text"
				inputMode="email"
				autoComplete="off"
				spellCheck={ false }
				help={ helpOrError(
					errors[ 'mail.to' ],
					routes.length
						? `${ addressHelp() } ${ __(
								'Gets the email when none of the routings below applies.',
								'formwerk'
						  ) }`
						: addressHelp()
				) }
			/>
			<Routes
				routes={ routes }
				fields={ form.fields }
				errors={ routeErrors }
				onChange={ ( next ) => setKey( 'routes', next ) }
			/>
			<TextControl
				{ ...controlProps }
				{ ...errorState( errors[ 'mail.subject' ] ) }
				id={ SUBJECT_ID }
				label={ __( 'Subject', 'formwerk' ) }
				value={ mail.subject }
				onChange={ set( 'subject' ) }
				onFocus={ focusSubject }
				help={ helpOrError( errors[ 'mail.subject' ] ) }
			/>
			<TextareaControl
				{ ...controlProps }
				{ ...errorState( errors[ 'mail.body' ] ) }
				id={ BODY_ID }
				label={ __( 'Email text', 'formwerk' ) }
				value={ mail.body }
				onChange={ set( 'body' ) }
				onFocus={ focusBody }
				rows={ 10 }
				help={ helpOrError(
					errors[ 'mail.body' ],
					__(
						'{all_fields} lists every field with its label. Keep it in the text and no answer can be missing from the email.',
						'formwerk'
					)
				) }
			/>
			<PlaceholderBar fields={ form.fields } onInsert={ insert } />
		</div>
	);
}
