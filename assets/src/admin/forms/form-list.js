import { speak } from '@wordpress/a11y';
import apiFetch from '@wordpress/api-fetch';
import {
	Button,
	FormFileUpload,
	Modal,
	Notice,
	SearchControl,
	Spinner,
} from '@wordpress/components';
import { useCopyToClipboard } from '@wordpress/compose';
import { useCallback, useEffect, useRef, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { describeError } from '../smtp/errors';
import Appearance from './appearance';

// From this many forms on, a search field helps to find one.
const SEARCH_FROM = 8;

// Same limit as the server: an exported form is far smaller.
const MAX_IMPORT_BYTES = 1024 * 1024;

function fileName( form ) {
	const slug = form.title
		.toLowerCase()
		.replace( /ä/g, 'ae' )
		.replace( /ö/g, 'oe' )
		.replace( /ü/g, 'ue' )
		.normalize( 'NFKD' )
		.replace( /[\u0300-\u036f]/g, '' )
		.replace( /ß/g, 'ss' )
		.replace( /[^a-z0-9]+/g, '-' )
		.replace( /^-+|-+$/g, '' )
		.slice( 0, 60 );
	return `formwerk-${ slug || form.id }.json`;
}

function download( name, data ) {
	const url = window.URL.createObjectURL(
		new window.Blob( [ JSON.stringify( data, null, '\t' ) ], {
			type: 'application/json',
		} )
	);
	const link = document.createElement( 'a' );
	link.href = url;
	link.download = name;
	document.body.appendChild( link );
	link.click();
	link.remove();
	window.setTimeout( () => window.URL.revokeObjectURL( url ), 1000 );
}

// Formwerk's own errors already say what did not happen; others get that sentence in front.
function messageOf( failure, whatHappened ) {
	return typeof failure?.code === 'string' &&
		failure.code.startsWith( 'formwerk_' ) &&
		failure.message
		? failure.message
		: describeError( failure, whatHappened );
}

// Where a problem is, so it can be found on the other site without the builder's links.
function locate( error, form ) {
	const fields = Array.isArray( form?.fields ) ? form.fields : [];
	const steps = Array.isArray( form?.steps ) ? form.steps : [];
	if ( error.field ) {
		const index = fields.findIndex(
			( field ) => field?.id === error.field
		);
		const label = index >= 0 ? fields[ index ]?.label : '';
		if ( index < 0 ) {
			return __( 'A field', 'formwerk' );
		}
		return label
			? sprintf(
					/* translators: 1: position of the field, 2: its label. */
					__( 'Field %1$d “%2$s”', 'formwerk' ),
					index + 1,
					label
			  )
			: sprintf(
					/* translators: %d: position of the field. */
					__( 'Field %d (no label)', 'formwerk' ),
					index + 1
			  );
	}
	if ( error.path === 'mail.routes' ) {
		return error.route === undefined || error.route === null
			? __( 'Notification: routing by answers', 'formwerk' )
			: sprintf(
					/* translators: %d: number of the routing. */
					__( 'Notification: routing %d', 'formwerk' ),
					error.route + 1
			  );
	}
	if ( error.step ) {
		const index = steps.findIndex( ( step ) => step?.id === error.step );
		return sprintf(
			/* translators: %d: position of the step. */
			__( 'Step %d', 'formwerk' ),
			index + 1
		);
	}
	return (
		{
			title: __( 'Name of the form', 'formwerk' ),
			steps: __( 'Steps', 'formwerk' ),
			fields: __( 'Fields', 'formwerk' ),
			'mail.to': __( 'Notification: recipients', 'formwerk' ),
			'mail.subject': __( 'Notification: subject', 'formwerk' ),
			'mail.body': __( 'Notification: text', 'formwerk' ),
			'confirm.to_field': __( 'Confirmation: recipient', 'formwerk' ),
			'confirm.subject': __( 'Confirmation: subject', 'formwerk' ),
			'confirm.body': __( 'Confirmation: text', 'formwerk' ),
		}[ error.path ] || ''
	);
}

// The problems the server listed, each with its place, so nobody has to guess what is wrong in the file.
function problemsOf( failure, form ) {
	const errors = failure?.data?.errors;
	if ( ! Array.isArray( errors ) ) {
		return [];
	}
	return [
		...new Set(
			errors.map( ( error ) => {
				const where = locate( error, form );
				return where
					? sprintf(
							/* translators: 1: where the problem is, 2: what is wrong. */
							__( '%1$s: %2$s', 'formwerk' ),
							where,
							error.message
					  )
					: error.message;
			} )
		),
	];
}

export function Shortcode( { id } ) {
	const code = `[formwerk id="${ id }"]`;
	const [ copied, setCopied ] = useState( false );
	const ref = useCopyToClipboard( code, () => setCopied( true ) );

	useEffect( () => {
		if ( ! copied ) {
			return undefined;
		}
		const timer = window.setTimeout( () => setCopied( false ), 3000 );
		return () => window.clearTimeout( timer );
	}, [ copied ] );

	return (
		<span className="formwerk-shortcode">
			<code>{ code }</code>
			<Button
				variant="tertiary"
				size="small"
				ref={ ref }
				aria-label={
					copied
						? __( 'Shortcode copied', 'formwerk' )
						: sprintf(
								/* translators: %s: shortcode. */
								__( 'Copy shortcode %s', 'formwerk' ),
								code
						  )
				}
			>
				{ copied
					? __( 'Copied', 'formwerk' )
					: __( 'Copy', 'formwerk' ) }
			</Button>
			<span className="screen-reader-text" role="status">
				{ copied && __( 'Shortcode copied.', 'formwerk' ) }
			</span>
		</span>
	);
}

export default function FormList( { onOpen, focusFormId } ) {
	const [ forms, setForms ] = useState( null );
	const focused = useRef( false );

	// Coming back from a form: focus stays where the person left off.
	useEffect( () => {
		if ( ! forms || focused.current || focusFormId === undefined ) {
			return;
		}
		focused.current = true;
		const target =
			document.getElementById( `formwerk-edit-${ focusFormId }` ) ||
			document.getElementById( 'formwerk-add-form' );
		if ( focusFormId !== null ) {
			target?.focus();
		}
	}, [ forms, focusFormId ] );
	const [ error, setError ] = useState( '' );
	const [ toDelete, setToDelete ] = useState( null );
	const [ isDeleting, setIsDeleting ] = useState( false );
	// Result of copying, exporting or importing: { status, message, problems, formId, returnTo }.
	const [ notice, setNotice ] = useState( null );
	const [ busy, setBusy ] = useState( '' );
	const [ query, setQuery ] = useState( '' );
	const noticeRef = useRef( null );
	const searchRef = useRef( null );

	// Focus to a place that stays: the search field if there is one, else "Add form".
	const focusList = () =>
		window.setTimeout( () => {
			(
				searchRef.current ||
				document.getElementById( 'formwerk-add-form' )
			)?.focus();
		}, 0 );

	useEffect( () => {
		if ( notice ) {
			noticeRef.current?.focus();
		}
	}, [ notice ] );

	// Closing the notice puts focus back where the person was, not at the top of the page.
	const closeNotice = () => {
		const target = notice?.returnTo;
		setNotice( null );
		window.setTimeout( () => {
			(
				document.getElementById( target ) ||
				document.getElementById( 'formwerk-add-form' )
			)?.focus();
		}, 0 );
	};

	const load = useCallback( () => {
		setError( '' );
		apiFetch( { path: '/formwerk/v1/forms' } )
			.then( ( response ) => setForms( response.forms ) )
			.catch( ( failure ) =>
				setError(
					describeError(
						failure,
						__( 'The forms could not be loaded.', 'formwerk' )
					)
				)
			);
	}, [] );

	useEffect( load, [ load ] );

	const remove = () => {
		setIsDeleting( true );
		apiFetch( {
			path: `/formwerk/v1/forms/${ toDelete.id }`,
			method: 'DELETE',
		} )
			.then( () => {
				setForms( ( current ) =>
					current.filter( ( form ) => form.id !== toDelete.id )
				);
				setToDelete( null );
				// The row with the delete button is gone.
				focusList();
			} )
			.catch( ( failure ) => {
				setToDelete( null );
				setError(
					describeError(
						failure,
						__( 'The form was not deleted.', 'formwerk' )
					)
				);
			} )
			.finally( () => setIsDeleting( false ) );
	};

	// A new form from a copy or an import goes to the top of the list, like the newest change.
	const added = ( form, message ) => {
		// The new form must be visible, so its row can take the focus.
		setQuery( '' );
		setForms( ( current ) => [
			{
				id: form.id,
				title: form.title,
				changed: __( 'Just now', 'formwerk' ),
				fields: form.fields.filter(
					( field ) => field.type !== 'heading'
				).length,
				spam: 0,
			},
			...( current || [] ),
		] );
		setNotice( {
			status: 'success',
			message,
			formId: form.id,
			returnTo: `formwerk-edit-${ form.id }`,
		} );
	};

	const duplicate = ( form ) => {
		setBusy( `duplicate-${ form.id }` );
		setNotice( null );
		apiFetch( {
			path: `/formwerk/v1/forms/${ form.id }/duplicate`,
			method: 'POST',
		} )
			.then( ( copy ) =>
				added(
					copy,
					sprintf(
						/* translators: %s: name of the new form. */
						__( 'Copy saved as “%s”.', 'formwerk' ),
						copy.title
					)
				)
			)
			.catch( ( failure ) =>
				setNotice( {
					status: 'error',
					message: messageOf(
						failure,
						__( 'The form was not copied.', 'formwerk' )
					),
					problems: problemsOf( failure ),
					returnTo: `formwerk-duplicate-${ form.id }`,
				} )
			)
			.finally( () => setBusy( '' ) );
	};

	const exportForm = ( form ) => {
		setBusy( `export-${ form.id }` );
		setNotice( null );
		apiFetch( { path: `/formwerk/v1/forms/${ form.id }/export` } )
			.then( ( data ) => {
				const name = fileName( form );
				download( name, data );
				speak(
					sprintf(
						/* translators: %s: file name. */
						__( 'The file %s was downloaded.', 'formwerk' ),
						name
					)
				);
			} )
			.catch( ( failure ) =>
				setNotice( {
					status: 'error',
					message: messageOf(
						failure,
						__( 'The form was not exported.', 'formwerk' )
					),
					returnTo: `formwerk-export-${ form.id }`,
				} )
			)
			.finally( () => setBusy( '' ) );
	};

	const importFile = ( event ) => {
		const file = event.target.files?.[ 0 ];
		// Allows choosing the same file again after correcting it.
		event.target.value = '';
		if ( ! file ) {
			return;
		}
		const fail = ( message, problems = [] ) =>
			setNotice( {
				status: 'error',
				message,
				problems,
				returnTo: 'formwerk-import-form',
			} );
		let data;
		setNotice( null );
		if ( file.size > MAX_IMPORT_BYTES ) {
			fail(
				__(
					'This file is larger than 1 MB. A form exported from Formwerk is much smaller; choose the right file.',
					'formwerk'
				)
			);
			return;
		}
		setBusy( 'import' );
		file.text()
			.then( ( text ) => {
				try {
					data = JSON.parse( text );
				} catch {
					fail(
						__(
							'This file is not a form exported from Formwerk. Choose a file that was created with “Export”.',
							'formwerk'
						)
					);
					return undefined;
				}
				return apiFetch( {
					path: '/formwerk/v1/forms/import',
					method: 'POST',
					data,
				} ).then( ( form ) =>
					added(
						form,
						sprintf(
							/* translators: %s: name of the imported form. */
							__(
								'“%s” was imported. The addresses under “Send to” and in the routings come from the site it was exported from: check them before you add the form to a page.',
								'formwerk'
							),
							form.title
						)
					)
				);
			} )
			.catch( ( failure ) =>
				fail(
					messageOf(
						failure,
						__( 'The form was not imported.', 'formwerk' )
					),
					problemsOf( failure, data?.form )
				)
			)
			.finally( () => setBusy( '' ) );
	};

	const importButton = (
		<FormFileUpload
			accept=".json,application/json"
			onChange={ importFile }
			render={ ( { openFileDialog } ) => (
				<Button
					id="formwerk-import-form"
					variant="secondary"
					onClick={ openFileDialog }
					isBusy={ busy === 'import' }
					disabled={ busy !== '' }
					accessibleWhenDisabled
					__next40pxDefaultSize
				>
					{ __( 'Import form', 'formwerk' ) }
				</Button>
			) }
		/>
	);

	const searchable = forms && forms.length >= SEARCH_FROM;
	// Without the search field nothing may stay filtered, e.g. after deleting down to fewer forms.
	const needle = searchable ? query.trim().toLocaleLowerCase() : '';
	// "12", "#12" and a pasted [formwerk id="12"] all find form 12.
	const idInNeedle = /^\D*(\d+)\D*$/.exec( needle )?.[ 1 ];
	const visible =
		forms && needle
			? forms.filter(
					( form ) =>
						form.title.toLocaleLowerCase().includes( needle ) ||
						String( form.id ) === idInNeedle
			  )
			: forms;
	const found = visible ? visible.length : 0;

	// Say the number of hits once typing pauses, not after every key.
	useEffect( () => {
		if ( ! needle ) {
			return undefined;
		}
		const timer = window.setTimeout( () => {
			speak(
				0 === found
					? __( 'No form found.', 'formwerk' )
					: sprintf(
							/* translators: %d: number of forms found. */
							_n(
								'%d form found.',
								'%d forms found.',
								found,
								'formwerk'
							),
							found
					  )
			);
		}, 500 );
		return () => window.clearTimeout( timer );
	}, [ needle, found ] );

	const addButton = (
		<Button
			id="formwerk-add-form"
			variant="primary"
			onClick={ () => onOpen( 0 ) }
			__next40pxDefaultSize
		>
			{ __( 'Add form', 'formwerk' ) }
		</Button>
	);

	return (
		<div className="formwerk-forms">
			{ notice && (
				<div
					ref={ noticeRef }
					tabIndex={ -1 }
					className="formwerk-notice"
				>
					<Notice
						status={ notice.status }
						onRemove={ closeNotice }
						// Focus moves to the notice, which reads it out; announcing it as well would say it twice.
						spokenMessage=""
					>
						<p>{ notice.message }</p>
						{ notice.problems?.length > 0 && (
							<ul className="formwerk-problems">
								{ notice.problems.map( ( problem ) => (
									<li key={ problem }>{ problem }</li>
								) ) }
							</ul>
						) }
						{ notice.formId && (
							<Button
								variant="secondary"
								onClick={ () => onOpen( notice.formId ) }
								__next40pxDefaultSize
							>
								{ __( 'Open form', 'formwerk' ) }
							</Button>
						) }
					</Notice>
				</div>
			) }

			{ error && (
				<Notice
					status="error"
					isDismissible={ false }
					className="formwerk-load-error"
				>
					<p>{ error }</p>
					<Button
						variant="secondary"
						onClick={ load }
						__next40pxDefaultSize
					>
						{ __( 'Try again', 'formwerk' ) }
					</Button>
				</Notice>
			) }

			{ ! forms && ! error && (
				<p className="formwerk-loading" role="status">
					<Spinner />
					{ __( 'Loading forms…', 'formwerk' ) }
				</p>
			) }

			{ forms && forms.length === 0 && (
				<div className="formwerk-empty">
					<h2>{ __( 'No forms yet', 'formwerk' ) }</h2>
					<p>
						{ __(
							'A form collects messages from visitors, for example a contact request or a registration. Every message is saved here and sent to you by email.',
							'formwerk'
						) }
					</p>
					<div className="formwerk-toolbar">
						{ addButton } { importButton }
					</div>
				</div>
			) }

			{ forms && forms.length > 0 && (
				<>
					<div className="formwerk-toolbar">
						{ addButton } { importButton }
						{ searchable && (
							<SearchControl
								className="formwerk-search"
								label={ __( 'Search forms', 'formwerk' ) }
								placeholder={ __(
									'Search by name or ID',
									'formwerk'
								) }
								ref={ searchRef }
								value={ query }
								onChange={ setQuery }
								__nextHasNoMarginBottom
							/>
						) }
					</div>
					<div
						className="formwerk-table-wrap"
						// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable region must be reachable by keyboard.
						tabIndex={ 0 }
						role="region"
						aria-label={ __( 'Forms', 'formwerk' ) }
					>
						<table className="widefat striped formwerk-form-table">
							<thead>
								<tr>
									<th scope="col">
										{ __( 'Form', 'formwerk' ) }
									</th>
									<th scope="col">
										{ __( 'Shortcode', 'formwerk' ) }
									</th>
									<th scope="col">
										{ __(
											'Fields to fill in',
											'formwerk'
										) }
									</th>
									<th scope="col">
										{ __( 'Last changed', 'formwerk' ) }
									</th>
									<th scope="col">
										{ __( 'Actions', 'formwerk' ) }
									</th>
								</tr>
							</thead>
							<tbody>
								{ visible.length === 0 && (
									<tr>
										<td colSpan={ 5 }>
											{ sprintf(
												/* translators: %s: search term. */
												__(
													'No form matches “%s”.',
													'formwerk'
												),
												query.trim()
											) }{ ' ' }
											<Button
												variant="link"
												onClick={ () => {
													setQuery( '' );
													focusList();
												} }
											>
												{ __(
													'Show all forms',
													'formwerk'
												) }
											</Button>
										</td>
									</tr>
								) }
								{ visible.map( ( form ) => (
									<tr key={ form.id }>
										<th
											scope="row"
											data-colname={ __(
												'Form',
												'formwerk'
											) }
										>
											<Button
												variant="link"
												onClick={ () =>
													onOpen( form.id )
												}
											>
												{ form.title }
											</Button>
											{ form.spam > 0 && (
												<span className="formwerk-spam-count">
													{ sprintf(
														/* translators: %d: number of rejected spam attempts. */
														_n(
															'%d spam attempt rejected',
															'%d spam attempts rejected',
															form.spam,
															'formwerk'
														),
														form.spam
													) }
												</span>
											) }
										</th>
										<td
											data-colname={ __(
												'Shortcode',
												'formwerk'
											) }
										>
											<Shortcode id={ form.id } />
										</td>
										<td
											data-colname={ __(
												'Fields to fill in',
												'formwerk'
											) }
										>
											{ form.fields }
										</td>
										<td
											className="formwerk-nowrap"
											data-colname={ __(
												'Last changed',
												'formwerk'
											) }
										>
											{ form.changed }
										</td>
										<td>
											<div className="formwerk-row-actions">
												<Button
													id={ `formwerk-edit-${ form.id }` }
													variant="secondary"
													size="compact"
													onClick={ () =>
														onOpen( form.id )
													}
													aria-label={ sprintf(
														/* translators: %s: form name. */
														__(
															'Edit “%s”',
															'formwerk'
														),
														form.title
													) }
												>
													{ __( 'Edit', 'formwerk' ) }
												</Button>
												<Button
													id={ `formwerk-duplicate-${ form.id }` }
													variant="tertiary"
													size="compact"
													isBusy={
														busy ===
														`duplicate-${ form.id }`
													}
													disabled={ busy !== '' }
													accessibleWhenDisabled
													onClick={ () =>
														duplicate( form )
													}
													aria-label={ sprintf(
														/* translators: %s: form name. */
														__(
															'Duplicate “%s”',
															'formwerk'
														),
														form.title
													) }
												>
													{ __(
														'Duplicate',
														'formwerk'
													) }
												</Button>
												<Button
													id={ `formwerk-export-${ form.id }` }
													variant="tertiary"
													size="compact"
													isBusy={
														busy ===
														`export-${ form.id }`
													}
													disabled={ busy !== '' }
													accessibleWhenDisabled
													onClick={ () =>
														exportForm( form )
													}
													aria-label={ sprintf(
														/* translators: %s: form name. */
														__(
															'Export “%s” as a file',
															'formwerk'
														),
														form.title
													) }
												>
													{ __(
														'Export',
														'formwerk'
													) }
												</Button>
												<Button
													variant="tertiary"
													size="compact"
													isDestructive
													onClick={ () =>
														setToDelete( form )
													}
													aria-label={ sprintf(
														/* translators: %s: form name. */
														__(
															'Delete “%s”',
															'formwerk'
														),
														form.title
													) }
												>
													{ __(
														'Delete',
														'formwerk'
													) }
												</Button>
											</div>
										</td>
									</tr>
								) ) }
							</tbody>
						</table>
					</div>
					<p className="formwerk-hint">
						{ __(
							'To show a form, paste its shortcode into a page, or add the “Formwerk form” block.',
							'formwerk'
						) }
					</p>
				</>
			) }

			{ forms && forms.length > 0 && window.formwerkAdmin?.canManage && (
				<Appearance />
			) }

			{ toDelete && (
				<Modal
					title={ sprintf(
						/* translators: %s: form name. */
						__( 'Delete the form “%s”?', 'formwerk' ),
						toDelete.title
					) }
					onRequestClose={ () => setToDelete( null ) }
					size="small"
				>
					<p>
						{ __(
							'Pages that show this form will show nothing in its place. Submissions already received are kept. The form itself cannot be restored.',
							'formwerk'
						) }
					</p>
					<div className="formwerk-modal-actions">
						<Button
							variant="tertiary"
							onClick={ () => setToDelete( null ) }
							__next40pxDefaultSize
						>
							{ __( 'Cancel', 'formwerk' ) }
						</Button>
						<Button
							variant="primary"
							isDestructive
							isBusy={ isDeleting }
							disabled={ isDeleting }
							accessibleWhenDisabled
							onClick={ remove }
							__next40pxDefaultSize
						>
							{ __( 'Delete form', 'formwerk' ) }
						</Button>
					</div>
				</Modal>
			) }
		</div>
	);
}
