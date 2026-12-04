<?php
/**
 * Admin page "Formwerk → Access".
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Admin;

use Formwerk\Plugin;

/**
 * Lets administrators choose which roles may work with forms and submissions.
 */
final class AccessPage {

	public const SLUG = 'formwerk-access';

	private const NONCE = 'formwerk_access';

	/**
	 * Registers the hooks.
	 */
	public function register(): void {
		add_action( 'admin_menu', array( $this, 'add_menu' ), 12 );
	}

	/**
	 * Adds the menu entry, after "Email".
	 */
	public function add_menu(): void {
		$hook = add_submenu_page(
			FormsPage::SLUG,
			__( 'Access', 'formwerk' ),
			__( 'Access', 'formwerk' ),
			Plugin::capability(),
			self::SLUG,
			array( $this, 'render' )
		);
		if ( $hook ) {
			add_action( 'load-' . $hook, array( $this, 'save' ) );
			add_action(
				'admin_print_styles-' . $hook,
				static function (): void {
					Screen::enqueue();
				}
			);
		}
	}

	/**
	 * Saves the choice, then reloads the page without the form data.
	 */
	public function save(): void {
		if ( ! isset( $_SERVER['REQUEST_METHOD'] ) || 'POST' !== $_SERVER['REQUEST_METHOD'] ) {
			return;
		}
		check_admin_referer( self::NONCE );
		if ( ! current_user_can( Plugin::capability() ) ) {
			wp_die( esc_html__( 'Only administrators can change who has access to Formwerk.', 'formwerk' ), '', array( 'response' => 403 ) );
		}
		$raw = array();
		foreach ( Access::EMPTY as $area => $unused ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Checked above.
			$raw[ $area ] = isset( $_POST['formwerk_access'][ $area ] ) ? array_map( 'sanitize_key', (array) wp_unslash( $_POST['formwerk_access'][ $area ] ) ) : array();
		}
		Access::save( $raw );

		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Checked above.
		$typed      = isset( $_POST['formwerk_recipients'] ) ? sanitize_textarea_field( wp_unslash( $_POST['formwerk_recipients'] ) ) : '';
		$recipients = Access::parse_recipients( $typed );
		update_option( Access::RECIPIENTS_OPTION, $recipients['entries'], false );

		$args = array( 'updated' => '1' );
		if ( array() !== $recipients['invalid'] ) {
			// Shown once after saving, so the administrator sees which entries were left out.
			set_transient( 'formwerk_access_invalid_' . get_current_user_id(), $recipients['invalid'], 60 );
			$args['invalid'] = '1';
		}
		wp_safe_redirect( add_query_arg( $args, admin_url( 'admin.php?page=' . self::SLUG ) ) );
		exit;
	}

	/**
	 * Prints the page.
	 */
	public function render(): void {
		$config = Access::config();
		$roles  = Access::eligible_roles();
		// Administrators of a single site have everything; in a network, site administrators may be chosen.
		if ( ! is_multisite() ) {
			unset( $roles['administrator'] );
		}
		$areas = array(
			'forms'       => array(
				'legend' => __( 'Build forms', 'formwerk' ),
				'help'   => __( 'Create, change, copy, import, export and delete forms. Notifications can only go to the addresses allowed below, so these roles cannot send submissions to themselves.', 'formwerk' ),
			),
			'submissions' => array(
				'legend' => __( 'Manage submissions', 'formwerk' ),
				'help'   => __( 'Read, export as CSV, send again and delete submissions. Submissions contain personal data of the people who filled in a form.', 'formwerk' ),
			),
		);
		?>
		<div class="wrap">
			<?php Screen::brand(); ?>
			<h1><?php esc_html_e( 'Access', 'formwerk' ); ?></h1>
			<?php
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only notice after saving.
			if ( isset( $_GET['updated'] ) ) :
				?>
				<div class="notice notice-success is-dismissible"><p><?php esc_html_e( 'Access saved.', 'formwerk' ); ?></p></div>
			<?php endif; ?>
			<?php
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only notice after saving.
			$invalid = isset( $_GET['invalid'] ) ? get_transient( 'formwerk_access_invalid_' . get_current_user_id() ) : false;
			if ( is_array( $invalid ) && array() !== $invalid ) :
				delete_transient( 'formwerk_access_invalid_' . get_current_user_id() );
				?>
				<div class="notice notice-warning">
					<p>
						<?php
						echo esc_html(
							sprintf(
								/* translators: %s: list of entries. */
								__( 'These entries are not complete email addresses or domains and were left out: %s. Write addresses like office@example.com and domains like @example.com.', 'formwerk' ),
								implode( ', ', $invalid )
							)
						);
						?>
					</p>
				</div>
			<?php endif; ?>
			<p class="formwerk-intro">
				<?php
				echo esc_html(
					is_multisite()
						? __( 'Network administrators can always do everything. Choose which other roles on this site may also work with forms and submissions. The email settings stay with network administrators.', 'formwerk' )
						: __( 'Administrators can always do everything. Choose which other roles may also work with forms and submissions. The email settings and this page stay with administrators.', 'formwerk' )
				);
				?>
			</p>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin.php?page=' . self::SLUG ) ); ?>">
				<?php wp_nonce_field( self::NONCE ); ?>
				<table class="form-table" role="presentation">
					<tbody>
					<?php foreach ( $areas as $area => $text ) : ?>
						<tr>
							<th scope="row"><?php echo esc_html( $text['legend'] ); ?></th>
							<td>
								<fieldset aria-describedby="formwerk-access-<?php echo esc_attr( $area ); ?>-help">
									<legend class="screen-reader-text"><?php echo esc_html( $text['legend'] ); ?></legend>
									<?php if ( array() === $roles ) : ?>
										<p><?php esc_html_e( 'There is no other role that can write posts on this site.', 'formwerk' ); ?></p>
									<?php endif; ?>
									<?php foreach ( $roles as $slug => $name ) : ?>
										<label>
											<input type="checkbox" name="formwerk_access[<?php echo esc_attr( $area ); ?>][]" value="<?php echo esc_attr( $slug ); ?>" <?php checked( in_array( $slug, $config[ $area ], true ) ); ?>>
											<?php echo esc_html( $name ); ?>
										</label><br>
									<?php endforeach; ?>
									<p class="description" id="formwerk-access-<?php echo esc_attr( $area ); ?>-help"><?php echo esc_html( $text['help'] ); ?></p>
								</fieldset>
							</td>
						</tr>
					<?php endforeach; ?>
						<tr>
							<th scope="row"><label for="formwerk-recipients"><?php esc_html_e( 'Allowed recipients', 'formwerk' ); ?></label></th>
							<td>
								<textarea id="formwerk-recipients" name="formwerk_recipients" rows="4" class="large-text code" aria-describedby="formwerk-recipients-help"><?php echo esc_textarea( implode( "\n", Access::recipients() ) ); ?></textarea>
								<p class="description" id="formwerk-recipients-help">
									<?php
									echo esc_html(
										sprintf(
											/* translators: %s: email address of the site administration. */
											__( 'Addresses that people who build forms may send notifications to, one per line. Write @example.com to allow a whole domain. The administration address %s is always allowed; administrators can use any address.', 'formwerk' ),
											(string) get_option( 'admin_email' )
										)
									);
									?>
								</p>
							</td>
						</tr>
					</tbody>
				</table>
				<p class="description">
					<?php esc_html_e( 'Only roles that can write posts are listed. Subscribers and customers never get access to submissions.', 'formwerk' ); ?>
				</p>
				<?php submit_button( __( 'Save access', 'formwerk' ) ); ?>
			</form>
		</div>
		<?php
	}
}
