import { speak } from '@wordpress/a11y';
import { Button, TextControl, TextareaControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

import ConditionsEditor, {
	conditionProblem,
	routeRule,
	routeSources,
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
		focusLater( `formwerk-mail-route-${ routes.length }-to` );
	};

	const removeRoute = ( index ) => {
		const next = routes.filter( ( _, position ) => position !== index );
		onChange( next );
		speak(
			sprintf(
				/* translators: %d: number of the routing. */
				__( 'Routing %d removed.', 'formwerk' ),
				index + 1
			)
		);
		focusLater(
			next.length
				? `formwerk-mail-route-${ Math.min(
						index,
						next.length - 1
				  ) }-to`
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
				const hasError =
					addressError ||
					conditionError ||
					conditionProblem( route, sources, fields, true );
				return (
					<fieldset
						key={ index }
						className={ `formwerk-route${
							hasError ? ' has-error' : ''
						}` }
					>
						<legend className="formwerk-route__legend">
							{ sprintf(
								/* translators: %d: number of the routing. */
								__( 'Routing %d', 'formwerk' ),
								index + 1
							) }
						</legend>
						<TextControl
							{ ...controlProps }
							{ ...errorState( addressError ) }
							id={ `${ id }-to` }
							label={ __( 'Email addresses', 'formwerk' ) }
							value={ route.to }
							onChange={ ( to ) =>
								setRoute( index, { ...route, to } )
							}
							type="text"
							inputMode="email"
							autoComplete="off"
							spellCheck={ false }
							help={ helpOrError( addressError, addressHelp() ) }
						/>
						<ConditionsEditor
							id={ `${ id }-condition` }
							condition={ route.conditions }
							sources={ sources }
							fields={ fields }
							forRoute
							error={ conditionError }
							onChange={ ( conditions ) =>
								setRoute( index, { ...route, conditions } )
							}
						/>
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
