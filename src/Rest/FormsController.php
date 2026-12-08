<?php
/**
 * REST endpoints for the form builder.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Rest;

use Formwerk\Admin\Access;
use Formwerk\Forms\FormRepository;
use Formwerk\Forms\Routing;
use Formwerk\Forms\Transfer;
use Formwerk\Frontend\Controller as FrontendController;
use Formwerk\Plugin;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * List, load, save, delete, copy and transfer forms.
 */
final class FormsController {

	/**
	 * Form storage.
	 *
	 * @var FormRepository
	 */
	private FormRepository $forms;

	/**
	 * Constructor.
	 *
	 * @param FormRepository $forms Form storage.
	 */
	public function __construct( FormRepository $forms ) {
		$this->forms = $forms;
	}

	/**
	 * Registers the routes.
	 */
	public function register_routes(): void {
		$permission = static function (): bool {
			return current_user_can( Plugin::FORMS_CAP );
		};
		// The look of all forms is a site setting, not part of a form.
		$manage = static function (): bool {
			return current_user_can( Plugin::capability() );
		};

		register_rest_route(
			SmtpController::NAMESPACE,
			'/forms',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'index' ),
					'permission_callback' => $permission,
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'save' ),
					'permission_callback' => $permission,
				),
			)
		);
		register_rest_route(
			SmtpController::NAMESPACE,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'settings' ),
					'permission_callback' => $manage,
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'save_settings' ),
					'permission_callback' => $manage,
					'args'                => array(
						'frontend_style' => array(
							'type'     => 'string',
							'enum'     => array( FrontendController::STYLE_THEME, FrontendController::STYLE_OWN ),
							'required' => true,
						),
					),
				),
			)
		);
		register_rest_route(
			SmtpController::NAMESPACE,
			'/forms/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'show' ),
					'permission_callback' => $permission,
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'save' ),
					'permission_callback' => $permission,
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'callback'            => array( $this, 'delete' ),
					'permission_callback' => $permission,
				),
			)
		);
		register_rest_route(
			SmtpController::NAMESPACE,
			'/forms/(?P<id>\d+)/duplicate',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'duplicate' ),
				'permission_callback' => $permission,
			)
		);
		register_rest_route(
			SmtpController::NAMESPACE,
			'/forms/(?P<id>\d+)/export',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'export' ),
				'permission_callback' => $permission,
			)
		);
		register_rest_route(
			SmtpController::NAMESPACE,
			'/forms/import',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import' ),
				'permission_callback' => $permission,
			)
		);
	}

	/**
	 * Site-wide settings of the forms.
	 */
	public function settings(): WP_REST_Response {
		return new WP_REST_Response(
			array(
				'frontend_style' => FrontendController::STYLE_OWN === get_option( FrontendController::STYLE_OPTION ) ? FrontendController::STYLE_OWN : FrontendController::STYLE_THEME,
			)
		);
	}

	/**
	 * Saves the site-wide settings.
	 *
	 * @param WP_REST_Request $request Request.
	 */
	public function save_settings( WP_REST_Request $request ): WP_REST_Response {
		update_option( FrontendController::STYLE_OPTION, (string) $request['frontend_style'], true );

		return $this->settings();
	}

	/**
	 * Lists the forms.
	 */
	public function index(): WP_REST_Response {
		return new WP_REST_Response( array( 'forms' => $this->forms->all() ) );
	}

	/**
	 * Returns one form; ID 0 returns the defaults for a new form.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function show( WP_REST_Request $request ) {
		$id   = (int) $request['id'];
		$form = 0 === $id ? $this->forms->blank() : $this->forms->find( $id );

		return null === $form ? $this->missing() : new WP_REST_Response( $form );
	}

	/**
	 * Creates or updates a form, or reports what blocks saving.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function save( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		if ( ! is_array( $params ) ) {
			return new WP_Error( 'formwerk_invalid_request', __( 'The form was not saved, because the request contained no data.', 'formwerk' ), array( 'status' => 400 ) );
		}
		$id      = (int) $request['id'];
		$current = $id > 0 ? $this->forms->find( $id ) : null;
		$blocked = $this->recipients_blocked( $params, null === $current ? null : (array) $current['mail'] );
		if ( null !== $blocked ) {
			return $this->rejected( array( $blocked ), __( 'The form was not saved. Please correct the points listed below.', 'formwerk' ) );
		}
		$result = $this->forms->save( $id, $params );
		if ( array() !== $result['errors'] ) {
			return $this->rejected( $result['errors'], __( 'The form was not saved. Please correct the points listed below.', 'formwerk' ) );
		}

		return new WP_REST_Response( $this->forms->find( $result['id'] ) );
	}

	/**
	 * Saves a copy of a form under a new name.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function duplicate( WP_REST_Request $request ) {
		$form = $this->forms->find( (int) $request['id'] );
		if ( null === $form ) {
			return $this->missing();
		}
		$copy          = Transfer::export( $form )['form'];
		$copy['title'] = Transfer::copy_title( (string) $form['title'], array_column( $this->forms->all(), 'title' ) );
		$result        = $this->forms->save( 0, $copy );
		if ( array() !== $result['errors'] ) {
			return $this->rejected( $result['errors'], __( 'The copy was not saved. Open the form, save it once and try again.', 'formwerk' ) );
		}
		// A copy of an unchecked import has the same foreign recipients.
		if ( ! empty( $form['imported'] ) ) {
			$this->forms->mark_imported( $result['id'] );
		}

		return new WP_REST_Response( $this->forms->find( $result['id'] ), 201 );
	}

	/**
	 * A form as a file for another site.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function export( WP_REST_Request $request ) {
		$form = $this->forms->find( (int) $request['id'] );

		return null === $form ? $this->missing() : new WP_REST_Response( Transfer::export( $form ) );
	}

	/**
	 * Creates a new form from an exported file. Never replaces an existing form.
	 *
	 * @param WP_REST_Request $request Request whose body is the file.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function import( WP_REST_Request $request ) {
		if ( strlen( (string) $request->get_body() ) > Transfer::MAX_BYTES ) {
			return new WP_Error( 'formwerk_import_too_large', __( 'This file is larger than 1 MB. A form exported from Formwerk is much smaller; choose the right file.', 'formwerk' ), array( 'status' => 413 ) );
		}
		$file = Transfer::unwrap( $request->get_json_params() );
		switch ( $file['error'] ) {
			case '':
				break;
			case 'format_newer':
				return new WP_Error( 'formwerk_import_newer', __( 'This file comes from a newer version of Formwerk. Update Formwerk on this site, then import it again.', 'formwerk' ), array( 'status' => 400 ) );
			default:
				return new WP_Error( 'formwerk_import_invalid', __( 'This file is not a form exported from Formwerk. Choose a file that was created with “Export”.', 'formwerk' ), array( 'status' => 400 ) );
		}

		$summary = __( 'The form was not imported. The file contains the problems listed below; correct them on the original site and export it again.', 'formwerk' );
		$blocked = $this->recipients_blocked( (array) $file['form'], null );
		if ( null !== $blocked ) {
			return $this->rejected( array( $blocked ), $summary, true );
		}
		$result = $this->forms->save( 0, (array) $file['form'] );
		if ( array() !== $result['errors'] ) {
			return $this->rejected( $result['errors'], $summary, true );
		}
		$this->forms->mark_imported( $result['id'] );

		return new WP_REST_Response( $this->forms->find( $result['id'] ), 201 );
	}

	/**
	 * People who may not change the email settings may only send notifications to addresses an
	 * administrator allowed under "Access". A list the form already had may stay as it is: "Send to"
	 * its own previous addresses, a routing the addresses of one of the previous routings. So
	 * addresses cannot be moved where they would receive more than an administrator set up.
	 *
	 * Checked on the values as they will be saved, so shortening cannot change an address afterwards.
	 *
	 * @param array<string, mixed>      $params  Form as sent.
	 * @param array<string, mixed>|null $current Mail settings saved so far; null for a new form.
	 *
	 * @return array<string, mixed>|null The error, or null when the recipients may be used.
	 */
	private function recipients_blocked( array $params, ?array $current ): ?array {
		if ( current_user_can( Plugin::capability() ) ) {
			return null;
		}
		$mail    = isset( $params['mail'] ) && is_array( $params['mail'] ) ? $params['mail'] : array();
		$allowed = Access::recipients();
		$admin   = (string) get_option( 'admin_email' );
		$to      = Routing::line( isset( $mail['to'] ) && is_string( $mail['to'] ) ? $mail['to'] : '' );
		$before  = null === $current ? array() : array( (string) ( $current['to'] ?? '' ) );
		if ( ! Access::recipients_allowed( $to, $allowed, $admin, $before ) ) {
			return array(
				'path' => 'mail.to',
				'code' => 'mail_to_not_allowed',
			);
		}
		$before = null === $current ? array() : array_column( Routing::clean( $current['routes'] ?? array() ), 'to' );
		foreach ( Routing::clean( $mail['routes'] ?? array() ) as $index => $route ) {
			if ( ! Access::recipients_allowed( $route['to'], $allowed, $admin, $before ) ) {
				return array(
					'path'  => 'mail.routes',
					'route' => $index,
					'code'  => 'mail_to_not_allowed',
				);
			}
		}

		return null;
	}

	/**
	 * Error response that names every problem.
	 *
	 * @param array<int, array<string, mixed>> $problems  Errors from the repository.
	 * @param string                           $summary   What did not happen.
	 * @param bool                             $importing Whether the problems are in an imported file.
	 */
	private function rejected( array $problems, string $summary, bool $importing = false ): WP_Error {
		$errors = array();
		foreach ( $problems as $error ) {
			$error['message'] = $importing && 'placeholder_unknown' === $error['code']
				? sprintf(
					/* translators: %s: list of placeholders. */
					__( 'These placeholders do not match any field and would be sent as they are: %s.', 'formwerk' ),
					implode( ', ', (array) $error['placeholders'] )
				)
				: $this->error_message( $error );
			$errors[] = $error;
		}
		$missing = 'form_missing' === $problems[0]['code'];

		return new WP_Error(
			$missing ? 'formwerk_form_missing' : 'formwerk_invalid_form',
			$missing ? $errors[0]['message'] : $summary,
			array(
				'status' => $missing ? 404 : 400,
				'errors' => $errors,
			)
		);
	}

	/**
	 * Deletes a form. Its submissions stay.
	 *
	 * @param WP_REST_Request $request Request.
	 *
	 * @return WP_REST_Response|WP_Error
	 */
	public function delete( WP_REST_Request $request ) {
		return $this->forms->delete( (int) $request['id'] ) ? new WP_REST_Response( array( 'deleted' => true ) ) : $this->missing();
	}

	/**
	 * Error for a form that does not exist.
	 */
	private function missing(): WP_Error {
		return new WP_Error( 'formwerk_form_missing', __( 'This form no longer exists. It may have been deleted in another tab.', 'formwerk' ), array( 'status' => 404 ) );
	}

	/**
	 * What is wrong with a default value, worded for the kind of field.
	 *
	 * @param string $reason Error code from the validator.
	 */
	private static function default_message( string $reason ): string {
		switch ( $reason ) {
			case 'option_invalid':
				return __( 'The default value is not one of the options. Choose an option, or “None”.', 'formwerk' );
			case 'email_invalid':
				return __( 'The default value is not an email address. Enter one like name@example.com, or leave it empty.', 'formwerk' );
			case 'url_invalid':
				return __( 'The default value is not a web address. Enter one like www.example.com, or leave it empty.', 'formwerk' );
			case 'tel_invalid':
				return __( 'The default value is not a phone number. Enter one using digits, like 0221 123456, or leave it empty.', 'formwerk' );
			case 'number_invalid':
				return __( 'The default value is not a number. Enter one like 18 or 2.5, or leave it empty.', 'formwerk' );
			case 'date_invalid':
				return __( 'The default value is not a date. Choose a date, or leave it empty.', 'formwerk' );
			case 'time_invalid':
				return __( 'The default value is not a time. Enter one like 14:30, or leave it empty.', 'formwerk' );
			case 'too_long':
				return __( 'The default value is too long. Shorten it.', 'formwerk' );
		}

		return __( 'The default value does not fit this field. Correct it, or leave it empty.', 'formwerk' );
	}

	/**
	 * Says what is wrong and what to do about it.
	 *
	 * @param array<string, mixed> $error Error from the repository.
	 */
	private function error_message( array $error ): string {
		switch ( $error['code'] ) {
			case 'title_required':
				return __( 'Give the form a name, so you can find it again.', 'formwerk' );
			case 'fields_required':
				return __( 'Add at least one field that visitors can fill in.', 'formwerk' );
			case 'label_required':
				return __( 'Give this field a label, so visitors know what to enter.', 'formwerk' );
			case 'options_required':
				return __( 'Add at least one option to choose from.', 'formwerk' );
			case 'type_invalid':
				return __( 'This field type is not supported. Remove the field and add it again.', 'formwerk' );
			case 'steps_required':
				return __( 'A form in steps needs at least one step. Add a step, or switch the form type to “Simple”.', 'formwerk' );
			case 'too_many_steps':
				return __( 'A form can have at most 20 steps. Remove some steps.', 'formwerk' );
			case 'step_empty':
				return __( 'This step has no field to fill in. Move a field into it, or remove the step.', 'formwerk' );
			case 'condition_source':
				return __( 'A condition looks at a field that was removed or comes later. A condition can only use fields that come before; choose another field or remove the rule.', 'formwerk' );
			case 'condition_op':
				return __( 'A condition compares in a way that does not fit its field. Choose another comparison.', 'formwerk' );
			case 'condition_value':
				return __( 'A condition is missing the value to compare with. Enter it, or remove the rule.', 'formwerk' );
			case 'condition_number':
				return __( 'A condition compares a number field with something that is not a number. Enter a number like 18 or 2.5.', 'formwerk' );
			case 'condition_date':
				return __( 'A condition compares a date field with something that is not a date. Choose a date.', 'formwerk' );
			case 'condition_time':
				return __( 'A condition compares a time field with something that is not a time. Choose a time.', 'formwerk' );
			case 'prefill_reserved':
				return __( 'WordPress itself reads this field name from page addresses, so links cannot fill in the field. Switch off “Take the value from the page address”; the shortcode and the block can still fill it in.', 'formwerk' );
			case 'default_invalid':
				return self::default_message( (string) ( $error['reason'] ?? '' ) );
			case 'condition_option':
				return __( 'A condition uses an option that no longer exists. Choose one of the current options.', 'formwerk' );
			case 'too_many_fields':
				return __( 'A form can have at most 100 fields. Remove some fields.', 'formwerk' );
			case 'mail_to_required':
				return __( 'Enter the email address that should receive the submissions.', 'formwerk' );
			case 'mail_subject_required':
				return __( 'Enter a subject for the notification email.', 'formwerk' );
			case 'mail_body_required':
				return __( 'The email text is empty. Insert {all_fields} to send every field.', 'formwerk' );
			case 'mail_to_invalid':
				return __( 'Enter complete email addresses, separated by commas, for example info@example.com.', 'formwerk' );
			case 'mail_to_not_allowed':
				return __( 'You can only send notifications to addresses an administrator allowed under “Formwerk → Access”. Ask an administrator to add the address, or keep the previous one.', 'formwerk' );
			case 'mail_to_placeholder':
				return __( 'Only fixed email addresses can be used here, no placeholders. To send a copy to the person who filled in the form, switch on the confirmation in the “Confirmation” tab.', 'formwerk' );
			case 'route_to_required':
				return __( 'Enter the email addresses for this routing, or remove the routing.', 'formwerk' );
			case 'route_to_invalid':
				return __( 'Enter complete email addresses, separated by commas, for example sales@example.com.', 'formwerk' );
			case 'route_to_placeholder':
				return __( 'Only fixed email addresses can be used here, no placeholders. Nothing a visitor types can decide where the notification goes.', 'formwerk' );
			case 'route_conditions_required':
				return __( 'Add at least one rule that says when this routing applies, or put its addresses under “Send to”.', 'formwerk' );
			case 'route_source':
				return __( 'A rule looks at a field that was removed or has no answer. Choose another field, or remove the rule.', 'formwerk' );
			case 'route_op':
				return __( 'A rule compares in a way that does not fit its field. Choose another comparison.', 'formwerk' );
			case 'route_value':
				return __( 'A rule is missing the value to compare with. Enter it, or remove the rule.', 'formwerk' );
			case 'route_option':
				return __( 'A rule uses an option that no longer exists. Choose one of the current options.', 'formwerk' );
			case 'route_number':
				return __( 'A rule compares a number field with something that is not a number. Enter a number like 18 or 2.5.', 'formwerk' );
			case 'route_date':
				return __( 'A rule compares a date field with something that is not a date. Choose a date.', 'formwerk' );
			case 'route_time':
				return __( 'A rule compares a time field with something that is not a time. Choose a time.', 'formwerk' );
			case 'too_many_routes':
				return __( 'A form can have at most 20 routings. Remove some, or combine their rules.', 'formwerk' );
			case 'confirm_no_email_field':
				return __( 'The confirmation needs an email field in the form. Add one under “Fields”, or switch the confirmation off.', 'formwerk' );
			case 'confirm_to_required':
				return __( 'Choose the email field whose address receives the confirmation.', 'formwerk' );
			case 'confirm_subject_required':
				return __( 'Enter a subject for the confirmation.', 'formwerk' );
			case 'confirm_body_required':
				return __( 'The confirmation text is empty. Write a short thank-you, or switch the confirmation off.', 'formwerk' );
			case 'placeholder_unknown':
				return sprintf(
					/* translators: %s: list of placeholders. */
					__( 'These placeholders do not match any field and would be sent as they are: %s. Remove them or insert a placeholder from the list.', 'formwerk' ),
					implode( ', ', (array) $error['placeholders'] )
				);
			case 'form_missing':
				return __( 'This form no longer exists. It may have been deleted in another tab.', 'formwerk' );
			default:
				return __( 'The form could not be saved. Please try again.', 'formwerk' );
		}//end switch
	}
}
